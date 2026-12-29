"""
FFmpeg Utilities for SceneFlow Video Rendering

Provides functions for building FFmpeg commands with:
- Ken Burns effects (zoom/pan on static images)
- Audio track mixing
- Resolution and quality settings
- Text overlays (drawtext filter)
"""

import os
import subprocess
import json
import re
from typing import List, Dict, Any, Optional, Tuple

# Resolution presets (landscape). 9:16 swaps width and height.
RESOLUTIONS = {
    '720p': {'width': 1280, 'height': 720},
    '1080p': {'width': 1920, 'height': 1080},
    '4K': {'width': 3840, 'height': 2160},
}


def resolve_output_size(resolution: str = '1080p', aspect_ratio: str = '16:9') -> Tuple[int, int]:
    """Landscape preset, or the same pixel count turned vertical for 9:16."""
    res = RESOLUTIONS.get(resolution, RESOLUTIONS['1080p'])
    width, height = int(res['width']), int(res['height'])
    if aspect_ratio == '9:16':
        return height, width
    return width, height

# Scene-stitch encode. Delivery is the historical default. Draft is opt-in.
ENCODE_QUALITY_SETTINGS = {
    'delivery': {'preset': 'medium', 'crf': '23'},
    'draft': {'preset': 'veryfast', 'crf': '28'},
}

# Hardware-accelerated NVIDIA L4 NVENC (h264_nvenc) encode settings.
# Used automatically when running on Cloud Run NVIDIA L4 GPU with ENABLE_NVENC!=false;
# otherwise transparently falls back to CPU libx264 above.
NVENC_QUALITY_SETTINGS = {
    'delivery': {
        'preset': 'p5',
        'tune': 'hq',
        'cq': '23',
        'spatial_aq': True,
        'temporal_aq': True,
    },
    'draft': {
        'preset': 'p2',
        'tune': 'ull',
        'cq': '28',
        'spatial_aq': False,
        'temporal_aq': False,
    },
}

_NVENC_AVAILABLE_CACHE: Optional[bool] = None


def is_nvenc_available(force_refresh: bool = False) -> bool:
    """
    Detect whether NVIDIA NVENC (`h264_nvenc`) hardware encoding is usable.

    Checks:
      1. `ENABLE_NVENC` env var (set to 'false'/'0'/'no' to force CPU libx264)
      2. Presence of an NVIDIA GPU device (`/dev/nvidia0` or `nvidia-smi` exit 0)
      3. FFmpeg binary compiled with `h264_nvenc` encoder support
    """
    global _NVENC_AVAILABLE_CACHE
    if not force_refresh and _NVENC_AVAILABLE_CACHE is not None:
        return _NVENC_AVAILABLE_CACHE

    env_flag = os.environ.get('ENABLE_NVENC', 'auto').strip().lower()
    if env_flag in ('0', 'false', 'no', 'off'):
        _NVENC_AVAILABLE_CACHE = False
        return False

    has_gpu_device = os.path.exists('/dev/nvidia0')
    if not has_gpu_device:
        try:
            smi = subprocess.run(
                ['nvidia-smi', '-L'],
                capture_output=True,
                text=True,
                timeout=3,
            )
            has_gpu_device = smi.returncode == 0 and 'GPU' in (smi.stdout or '')
        except Exception:
            has_gpu_device = False

    if not has_gpu_device:
        _NVENC_AVAILABLE_CACHE = False
        return False

    try:
        enc = subprocess.run(
            ['ffmpeg', '-hide_banner', '-encoders'],
            capture_output=True,
            text=True,
            timeout=5,
        )
        has_nvenc = enc.returncode == 0 and 'h264_nvenc' in (enc.stdout or '')
    except Exception:
        has_nvenc = False

    _NVENC_AVAILABLE_CACHE = has_nvenc
    return has_nvenc


def build_video_encode_args(
    encode_quality: Optional[str] = 'delivery',
    use_nvenc: Optional[bool] = None,
) -> List[str]:
    """
    Build FFmpeg H.264 output encoding flags.

    Uses NVIDIA L4 hardware encoding (`h264_nvenc`) when available, and falls back
    seamlessly to CPU `libx264` otherwise.
    """
    quality = encode_quality if encode_quality in ENCODE_QUALITY_SETTINGS else 'delivery'
    nvenc_active = is_nvenc_available() if use_nvenc is None else bool(use_nvenc)

    if nvenc_active:
        nv = NVENC_QUALITY_SETTINGS[quality]
        args = [
            '-c:v', 'h264_nvenc',
            '-preset', nv['preset'],
            '-tune', nv['tune'],
            '-rc', 'vbr',
            '-cq', nv['cq'],
            '-b:v', '0',
        ]
        if nv['spatial_aq']:
            args.extend(['-spatial-aq', '1'])
        if nv['temporal_aq']:
            args.extend(['-temporal-aq', '1'])
        args.extend(['-pix_fmt', 'yuv420p'])
        return args

    spec = ENCODE_QUALITY_SETTINGS[quality]
    return [
        '-c:v', 'libx264',
        '-preset', spec['preset'],
        '-crf', spec['crf'],
        '-pix_fmt', 'yuv420p',
    ]


def fallback_nvenc_cmd_to_libx264(
    cmd: List[str],
    encode_quality: Optional[str] = 'delivery',
) -> Optional[List[str]]:
    """
    If `cmd` targets `h264_nvenc`, return an equivalent CPU `libx264` command
    for transparent runtime fallback; otherwise return None.
    """
    if 'h264_nvenc' not in cmd:
        return None
    cpu_args = build_video_encode_args(encode_quality=encode_quality, use_nvenc=False)
    nvenc_flags_with_values = {'-c:v', '-preset', '-tune', '-rc', '-cq', '-b:v', '-spatial-aq', '-temporal-aq', '-pix_fmt'}
    rebuilt: List[str] = []
    inserted = False
    i = 0
    while i < len(cmd):
        token = cmd[i]
        if token == '-c:v' and i + 1 < len(cmd) and cmd[i + 1] == 'h264_nvenc':
            rebuilt.extend(cpu_args)
            inserted = True
            i += 2
            continue
        if inserted and token in nvenc_flags_with_values and i + 1 < len(cmd):
            i += 2
            continue
        rebuilt.append(token)
        i += 1
    return rebuilt if inserted else None

# Requested fps must match probed fps this closely before stream copy is safe.
FPS_MATCH_TOLERANCE = 0.01

# Ken Burns effect parameters
# We scale images 2x to allow for pan/zoom headroom
SCALE_FACTOR = 2

# Bottom crop range for uploaded beat watermark removal (matches segmentVideoCrop.ts)
WATERMARK_CROP_MIN = 2
WATERMARK_CROP_MAX = 10

# Shorter than this a transition is imperceptible and not worth a filter pass.
MIN_TRANSITION_SEC = 0.1

# The xfade transition each authored effect renders as.
XFADE_BY_EFFECT = {
    'dissolve': 'fade',
    'fade': 'fadeblack',
}


def clamp_watermark_crop_percent(value: Any) -> Optional[int]:
    """Return validated crop percent (2–10) or None when disabled/invalid."""
    if value is None or value == '':
        return None
    try:
        n = round(float(value))
    except (TypeError, ValueError):
        return None
    if n < WATERMARK_CROP_MIN or n > WATERMARK_CROP_MAX:
        return None
    return n


def build_frame_crop_filter(crop_percent: Any) -> str:
    """FFmpeg crop filter fragment (includes trailing comma when non-empty)."""
    pct = clamp_watermark_crop_percent(crop_percent)
    if pct is None:
        return ''
    factor = 1 - pct / 100
    return f'crop=iw:ih*{factor}:0:0,'


def build_atempo_filter_chain(rate: float) -> str:
    """
    Chain FFmpeg atempo filters so each stays in the stable 0.5–2.0 range.
    atempo=2.0 doubles speed (halves output duration); atempo=0.5 halves speed.
    """
    try:
        rate = float(rate)
    except (TypeError, ValueError):
        rate = 1.0
    if rate <= 0:
        rate = 1.0
    if abs(rate - 1.0) < 1e-5:
        return ""
    parts: List[str] = []
    remaining = rate
    while remaining > 2.0 + 1e-9:
        parts.append("atempo=2.0")
        remaining /= 2.0
    while remaining < 0.5 - 1e-9:
        parts.append("atempo=0.5")
        remaining /= 0.5
    parts.append(f"atempo={remaining:.6f}")
    return ",".join(parts)


def build_loudnorm_filter(
    target_i: float = -14.0,
    true_peak: float = -1.5,
    lra: float = 11.0,
) -> str:
    """
    Build an EBU R128 / ITU-R BS.1770 loudness normalization filter fragment
    for 45m-60m episodic assembly so Veo, Kling, and TTS audio share uniform
    broadcast loudness (-14 LUFS default for streaming platforms).
    """
    return f"loudnorm=I={target_i:.1f}:TP={true_peak:.1f}:LRA={lra:.1f}"


def resolve_loudnorm_filter(loudness_target: Optional[str]) -> Optional[str]:
    """Return loudnorm filter for 'web-14lufs', 'podcast-16lufs', or 'broadcast-24lkfs', or None when 'off'/omitted."""
    if loudness_target == 'web-14lufs':
        return build_loudnorm_filter(-14.0, -1.5, 11.0)
    if loudness_target == 'podcast-16lufs':
        return build_loudnorm_filter(-16.0, -1.5, 11.0)
    if loudness_target == 'broadcast-24lkfs':
        return build_loudnorm_filter(-24.0, -2.0, 7.0)
    return None


def clamp_punch_in_scale(raw_scale: Any) -> Optional[float]:
    """Clamp zero-credit retention punch-in zoom factor (1.02..1.35); None when inactive."""
    try:
        scale = float(raw_scale)
    except (TypeError, ValueError):
        return None
    if scale != scale or scale <= 1.01:
        return None
    return min(1.35, max(1.02, scale))


def build_punch_in_filter(raw_scale: Any) -> str:
    """Return a centered optical punch-in scale+crop filter fragment (trailing comma) or empty string."""
    scale = clamp_punch_in_scale(raw_scale)
    if scale is None:
        return ""
    return f"scale=trunc(iw*{scale:.4f}/2)*2:trunc(ih*{scale:.4f}/2)*2,crop=iw/{scale:.4f}:ih/{scale:.4f},"


PORTRAIT_REFRAME_MODES = (
    'crop_fill',
    'smart_crop',
    'smart_crop_9x16',
    'blur_pillarbox',
    'blur_pillar',
    'blur_pillar_9x16',
    'split_screen',
    'split_screen_9x16',
    'split_lr_stack',
    'pip_br_stack',
    'pip_bl_stack',
    'pip_tr_stack',
    'pip_tl_stack',
)

COMPOSITE_UPLOADED_CLIP_LAYOUTS = {
    'split_side_by_side',
    'screen_with_pip_br',
    'screen_with_pip_bl',
    'screen_with_pip_tr',
    'screen_with_pip_tl',
}


def is_composite_uploaded_layout(segment: Dict[str, Any]) -> bool:
    """Return True when segment contains a 50/50 split or corner PiP host layout."""
    layout = str(segment.get('uploadedClipLayout') or '').strip().lower()
    if layout in COMPOSITE_UPLOADED_CLIP_LAYOUTS:
        return True
    return str(segment.get('recordingSource') or '').strip().lower() == 'desktop_pip'


def resolve_portrait_framing_mode(
    segment: Dict[str, Any],
    default_mode: Optional[str] = None,
) -> str:
    """Resolve 9:16 reframing mode, honoring Phase 2C uploaded split/PiP layouts."""
    raw = str(segment.get('portraitFramingMode') or default_mode or '').strip().lower()
    if raw in ('split_lr_stack', 'pip_br_stack', 'pip_bl_stack', 'pip_tr_stack', 'pip_tl_stack'):
        return raw

    layout = str(segment.get('uploadedClipLayout') or '').strip().lower()
    if layout == 'split_side_by_side' and raw in ('', 'auto', 'crop_fill', 'smart_crop', 'smart_crop_9x16', 'center_crop'):
        return 'split_lr_stack'
    if layout == 'screen_with_pip_br' and raw in ('', 'auto', 'crop_fill', 'smart_crop', 'smart_crop_9x16', 'center_crop'):
        return 'pip_br_stack'
    if layout == 'screen_with_pip_bl' and raw in ('', 'auto', 'crop_fill', 'smart_crop', 'smart_crop_9x16', 'center_crop'):
        return 'pip_bl_stack'
    if layout == 'screen_with_pip_tr' and raw in ('', 'auto', 'crop_fill', 'smart_crop', 'smart_crop_9x16', 'center_crop'):
        return 'pip_tr_stack'
    if layout == 'screen_with_pip_tl' and raw in ('', 'auto', 'crop_fill', 'smart_crop', 'smart_crop_9x16', 'center_crop'):
        return 'pip_tl_stack'

    if raw in ('crop_fill', 'smart_crop', 'smart_crop_9x16', 'center_crop'):
        return 'crop_fill'
    if raw in ('blur_pillarbox', 'blur_pillar', 'blur_pillar_9x16', 'documentary_matte'):
        return 'blur_pillarbox'
    if raw in ('split_screen', 'split_screen_9x16'):
        return 'split_screen'
    return 'letterbox'


def build_host_pip_composite_filter(
    mode: str = 'pip_corner',
    width: int = 1920,
    height: int = 1080,
    corner: str = 'br',
    scale_fraction: float = 0.26,
    margin_px: int = 28,
    border_px: int = 4,
) -> str:
    """
    Build an FFmpeg filter_complex compositing an uploaded screen/demo clip (`[0:v]`)
    with a cloned host clip (`[1:v]`) at zero AI credits:
    - Landscape `pip_corner`: full screen + bordered corner PiP host bubble
    - Landscape `split_side_by_side`: 50/50 left/right hstack
    - Portrait (`height > width`): top screen + bottom zoomed host vstack.
    """
    w = max(320, width - (width % 2))
    h = max(320, height - (height % 2))
    if h > w:
        top_h = (h // 2) - ((h // 2) % 2)
        bot_h = h - top_h
        return (
            f"[0:v]scale={w}:{top_h}:force_original_aspect_ratio=decrease,"
            f"pad={w}:{top_h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[bg_top];"
            f"[1:v]scale={w}:{bot_h}:force_original_aspect_ratio=increase,"
            f"crop={w}:{bot_h},setsar=1[host_bot];"
            f"[bg_top][host_bot]vstack=inputs=2,format=yuv420p[vout]"
        )

    if mode == 'split_side_by_side':
        left_w = (w // 2) - ((w // 2) % 2)
        right_w = w - left_w
        return (
            f"[0:v]scale={left_w}:{h}:force_original_aspect_ratio=increase,crop={left_w}:{h},setsar=1[left_pane];"
            f"[1:v]scale={right_w}:{h}:force_original_aspect_ratio=increase,crop={right_w}:{h},setsar=1[right_pane];"
            f"[left_pane][right_pane]hstack=inputs=2,format=yuv420p[vout]"
        )

    clamped_scale = min(0.36, max(0.18, float(scale_fraction or 0.26)))
    margin = max(8, min(96, int(margin_px or 28)))
    border = max(0, min(12, int(border_px or 4)))
    raw_pip_w = int(round(w * clamped_scale))
    pip_w = raw_pip_w - (raw_pip_w % 2)
    raw_pip_h = int(round((pip_w * 9) / 16))
    pip_h = raw_pip_h - (raw_pip_h % 2)

    corner_norm = str(corner or 'br').strip().lower()
    if corner_norm == 'bl':
        overlay_xy = f"{margin}:H-h-{margin}"
    elif corner_norm == 'tr':
        overlay_xy = f"W-w-{margin}:{margin}"
    elif corner_norm == 'tl':
        overlay_xy = f"{margin}:{margin}"
    else:
        overlay_xy = f"W-w-{margin}:H-h-{margin}"

    border_pad = (
        f",pad=iw+{border * 2}:ih+{border * 2}:{border}:{border}:color=0x06b6d4@0.85"
        if border > 0
        else ""
    )
    return (
        f"[0:v]scale={w}:{h}:force_original_aspect_ratio=decrease,"
        f"pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:black,setsar=1[bg_base];"
        f"[1:v]scale={pip_w}:{pip_h}:force_original_aspect_ratio=increase,"
        f"crop={pip_w}:{pip_h},setsar=1{border_pad}[host_pip];"
        f"[bg_base][host_pip]overlay={overlay_xy}:shortest=1,format=yuv420p[vout]"
    )


# Font mapping for text overlays (maps UI font names to system font names)
FONT_MAP = {
    'Montserrat': 'Montserrat',
    'Roboto': 'Roboto',
    'RobotoMono': 'Roboto Mono',
    'Lora': 'Lora',
}

# Default fallback font (fontconfig name)
DEFAULT_FONT = 'DejaVu Sans'
# Absolute path — reliable when fontconfig name resolution fails in drawtext
DEJAVU_SANS_TTF = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf'


def escape_drawtext(text: str) -> str:
    """
    Escape text for FFmpeg drawtext filter.
    Special characters need to be escaped: \\, ', :, %
    """
    # First escape backslashes
    text = text.replace('\\', '\\\\\\\\')
    # Escape single quotes
    text = text.replace("'", "\\'")
    # Escape colons
    text = text.replace(':', '\\:')
    # Escape percent signs (FFmpeg uses them for timestamps)
    text = text.replace('%', '\\%')
    return text


def hex_to_ffmpeg_color(hex_color: str, opacity: float = 1.0) -> str:
    """
    Convert hex color (#RRGGBB) to FFmpeg color format (0xRRGGBBAA).
    
    Args:
        hex_color: Color in #RRGGBB format
        opacity: Opacity from 0.0 to 1.0
    
    Returns:
        FFmpeg color string like 0xRRGGBBAA
    """
    # Remove # if present
    hex_color = hex_color.lstrip('#')
    
    # Convert opacity to hex (00-FF)
    alpha = int(opacity * 255)
    alpha_hex = f'{alpha:02X}'
    
    return f'0x{hex_color}{alpha_hex}'


def get_font_file(font_family: str, font_weight: int = 400) -> str:
    """
    Get the path to a font file based on family and weight.
    
    Args:
        font_family: Font family name (Montserrat, Roboto, etc.)
        font_weight: Font weight (100-900)
    
    Returns:
        Path to the font file
    """
    # Determine weight suffix based on weight value
    weight_suffixes = {
        100: 'Thin',
        200: 'ExtraLight',
        300: 'Light',
        400: 'Regular',
        500: 'Medium',
        600: 'SemiBold',
        700: 'Bold',
        800: 'ExtraBold',
        900: 'Black',
    }
    
    # Find closest weight
    closest_weight = min(weight_suffixes.keys(), key=lambda x: abs(x - font_weight))
    weight_name = weight_suffixes[closest_weight]
    
    # Build font file path
    font_dir_map = {
        'Montserrat': '/usr/share/fonts/google/montserrat',
        'Roboto': '/usr/share/fonts/google/roboto',
        'RobotoMono': '/usr/share/fonts/google/robotomono',
        'Lora': '/usr/share/fonts/liberation2',  # Lora falls back to Liberation Serif
    }
    
    # Font name mapping (in case of fallbacks)
    font_name_map = {
        'Montserrat': 'Montserrat',
        'Roboto': 'Roboto',
        'RobotoMono': 'RobotoMono',
        'Lora': 'LiberationSerif',  # Fallback for Lora
    }
    
    font_dir = font_dir_map.get(font_family, '')
    font_base_name = font_name_map.get(font_family, font_family)
    
    if not font_dir:
        if os.path.exists(DEJAVU_SANS_TTF):
            return DEJAVU_SANS_TTF
        return DEFAULT_FONT
    
    # Try to find the font file with the right weight
    # Google Fonts use naming like: Montserrat-Bold.ttf, Roboto-Medium.ttf
    font_file = os.path.join(font_dir, f'{font_base_name}-{weight_name}.ttf')
    
    # Check if static folder exists (Google Fonts sometimes use static subfolder)
    static_font_file = os.path.join(font_dir, 'static', f'{font_base_name}-{weight_name}.ttf')
    
    if os.path.exists(static_font_file):
        return static_font_file
    elif os.path.exists(font_file):
        return font_file
    else:
        # Try with just the family name + Regular
        regular_file = os.path.join(font_dir, f'{font_base_name}-Regular.ttf')
        static_regular = os.path.join(font_dir, 'static', f'{font_base_name}-Regular.ttf')
        
        if os.path.exists(static_regular):
            return static_regular
        elif os.path.exists(regular_file):
            return regular_file
        else:
            print(f"[FFmpeg] Warning: Font file not found for {font_family}-{weight_name}, falling back")
            if os.path.exists(DEJAVU_SANS_TTF):
                return DEJAVU_SANS_TTF
            return FONT_MAP.get(font_family, DEFAULT_FONT)


def build_drawtext_filter(
    overlay: Dict[str, Any],
    input_label: str,
    output_label: str,
    width: int = 1920,
    height: int = 1080,
) -> str:
    """
    Build FFmpeg drawtext filter for a text overlay.
    
    Args:
        overlay: Text overlay specification dict
        input_label: Input stream label (e.g., "[outv]")
        output_label: Output stream label (e.g., "[text0]")
        width: Video width in pixels
        height: Video height in pixels
    
    Returns:
        FFmpeg filter string for this text overlay
    """
    text = escape_drawtext(overlay.get('text', ''))
    x = overlay.get('x', 0)
    y = overlay.get('y', 0)
    anchor = overlay.get('anchor', 'top-left')
    font_family = overlay.get('fontFamily', 'Montserrat')
    font_size = overlay.get('fontSize', 48)
    font_weight = overlay.get('fontWeight', 400)
    color = overlay.get('color', '#FFFFFF')
    bg_color = overlay.get('backgroundColor')
    bg_opacity = overlay.get('backgroundOpacity', 0.7)
    text_shadow = overlay.get('textShadow', False)
    start_time = overlay.get('startTime', 0)
    duration = overlay.get('duration', -1)  # -1 means full video
    fade_in_ms = overlay.get('fadeInMs', 0)
    fade_out_ms = overlay.get('fadeOutMs', 0)
    subtext = overlay.get('subtext', '')
    
    # Get font file path
    font_file = get_font_file(font_family, font_weight)
    
    # Convert hex color to FFmpeg format
    fontcolor = hex_to_ffmpeg_color(color)
    
    # Build position expression based on anchor
    # x and y are pixel positions from UI
    if anchor == 'top-left':
        x_expr = str(x)
        y_expr = str(y)
    elif anchor == 'top-center':
        x_expr = f'{x}-(tw/2)'
        y_expr = str(y)
    elif anchor == 'center':
        x_expr = f'{x}-(tw/2)'
        y_expr = f'{y}-(th/2)'
    elif anchor == 'bottom-left':
        x_expr = str(x)
        y_expr = f'{y}-th'
    elif anchor == 'bottom-center':
        x_expr = f'{x}-(tw/2)'
        y_expr = f'{y}-th'
    elif anchor == 'bottom-right':
        x_expr = f'{x}-tw'
        y_expr = f'{y}-th'
    else:
        x_expr = str(x)
        y_expr = str(y)
    
    # Build enable expression for timing
    if duration > 0:
        end_time = start_time + duration
        enable_expr = f"between(t,{start_time},{end_time})"
    else:
        enable_expr = f"gte(t,{start_time})"
    
    # Build alpha expression for fade effects
    fade_in_sec = fade_in_ms / 1000.0
    fade_out_sec = fade_out_ms / 1000.0
    
    if fade_in_sec > 0 or fade_out_sec > 0:
        alpha_parts = []
        
        if fade_in_sec > 0:
            # Fade in: from 0 to 1 over fade_in duration
            alpha_parts.append(f"if(lt(t,{start_time + fade_in_sec}),(t-{start_time})/{fade_in_sec},1)")
        
        if fade_out_sec > 0 and duration > 0:
            end_time = start_time + duration
            fade_out_start = end_time - fade_out_sec
            # Fade out: from 1 to 0 over fade_out duration
            alpha_parts.append(f"if(gt(t,{fade_out_start}),({end_time}-t)/{fade_out_sec},1)")
        
        if len(alpha_parts) == 2:
            alpha_expr = f"min({alpha_parts[0]},{alpha_parts[1]})"
        elif len(alpha_parts) == 1:
            alpha_expr = alpha_parts[0]
        else:
            alpha_expr = "1"
    else:
        alpha_expr = "1"
    
    # Build drawtext filter parts
    filter_parts = [
        f"fontfile='{font_file}'" if os.path.exists(font_file) else f"font='{font_file}'",
        f"text='{text}'",
        f"fontsize={font_size}",
        f"fontcolor={fontcolor}",
        f"x={x_expr}",
        f"y={y_expr}",
        f"enable='{enable_expr}'",
    ]
    
    # Add alpha for fades
    if alpha_expr != "1":
        filter_parts.append(f"alpha='{alpha_expr}'")
    
    # Add background box if specified
    if bg_color:
        box_color = hex_to_ffmpeg_color(bg_color, bg_opacity)
        filter_parts.extend([
            "box=1",
            f"boxcolor={box_color}",
            "boxborderw=10",
        ])
    
    # Add text shadow
    if text_shadow:
        filter_parts.extend([
            "shadowcolor=0x00000080",
            "shadowx=2",
            "shadowy=2",
        ])
    
    # Build the filter string
    filter_str = f"{input_label}drawtext={':'.join(filter_parts)}{output_label}"
    
    return filter_str


def build_text_overlay_filters(
    text_overlays: List[Dict[str, Any]],
    input_label: str,
    output_label: str,
    width: int = 1920,
    height: int = 1080,
) -> List[str]:
    """
    Build FFmpeg filter chain for multiple text overlays.
    
    Args:
        text_overlays: List of text overlay specifications
        input_label: Input stream label (e.g., "[outv]")
        output_label: Final output stream label (e.g., "[final]")
        width: Video width in pixels
        height: Video height in pixels
    
    Returns:
        List of FFmpeg filter strings to chain together
    """
    if not text_overlays:
        return []
    
    filters = []
    current_label = input_label
    
    for i, overlay in enumerate(text_overlays):
        is_last = (i == len(text_overlays) - 1)
        next_label = output_label if is_last else f"[text{i}]"
        
        filter_str = build_drawtext_filter(
            overlay=overlay,
            input_label=current_label,
            output_label=next_label,
            width=width,
            height=height,
        )
        filters.append(filter_str)
        current_label = next_label
    
    return filters


def build_watermark_text_filter(
    watermark: Dict[str, Any],
    input_label: str,
    output_label: str,
    width: int = 1920,
    height: int = 1080,
) -> str:
    """
    Build FFmpeg drawtext filter for a text watermark (applied to entire video).
    """
    # .get('text', default) returns None if JSON had "text": null — coalesce for a visible burn-in
    raw_text = watermark.get('text') or 'SceneFlow Studio'
    text = escape_drawtext(str(raw_text))
    anchor = watermark.get('anchor', 'bottom-right')
    padding = watermark.get('padding', 60)
    
    text_style = watermark.get('textStyle', {})
    font_family = text_style.get('fontFamily', 'Montserrat')
    # Pixels from API; clamp so drawtext never gets fontsize=0 (invisible) or absurd values
    try:
        font_size = int(text_style.get('fontSize', 32))
    except (TypeError, ValueError):
        font_size = 32
    font_size = max(12, min(font_size, height))
    font_weight = text_style.get('fontWeight', 400)
    color = text_style.get('color', '#FFFFFF')
    opacity = float(text_style.get('opacity', 0.7))
    opacity = min(max(opacity, 0.0), 1.0)
    text_shadow = text_style.get('textShadow', True)
    
    # Get font file path
    font_file = get_font_file(font_family, font_weight)
    
    # Same as text overlays: bundled alpha in fontcolor via hex_to_ffmpeg_color (requires explicit fontfile when possible).
    color_hex = str(color).lstrip('#')
    if len(color_hex) < 6 or not all(c in '0123456789abcdefABCDEF' for c in color_hex[:6]):
        color_hex = 'FFFFFF'
    fontcolor = hex_to_ffmpeg_color(color_hex[:6], opacity)

    # Calculate position based on anchor
    if anchor == 'top-left':
        x_expr = str(padding)
        y_expr = str(padding)
    elif anchor == 'top-center':
        x_expr = f'(w-tw)/2'
        y_expr = str(padding)
    elif anchor == 'top-right':
        x_expr = f'w-tw-{padding}'
        y_expr = str(padding)
    elif anchor == 'bottom-left':
        x_expr = str(padding)
        y_expr = f'h-th-{padding}'
    elif anchor == 'bottom-center':
        x_expr = f'(w-tw)/2'
        y_expr = f'h-th-{padding}'
    elif anchor == 'bottom-right':
        x_expr = f'w-tw-{padding}'
        y_expr = f'h-th-{padding}'
    else:
        x_expr = f'w-tw-{padding}'
        y_expr = f'h-th-{padding}'
    
    # Build drawtext filter parts (match text overlays: no fix_bounds — some FFmpeg builds
    # mis-handle fix_bounds with labeled filter_complex chains, which can drop the watermark)
    filter_parts = [
        f"fontfile='{font_file}'" if os.path.exists(font_file) else f"font='{font_file}'",
        f"text='{text}'",
        f"fontsize={font_size}",
        f"fontcolor={fontcolor}",
        f"x={x_expr}",
        f"y={y_expr}",
    ]
    
    # Add text shadow for better visibility
    if text_shadow:
        filter_parts.extend([
            "shadowcolor=0x00000080",
            "shadowx=2",
            "shadowy=2",
        ])
    
    # Build the filter string
    filter_str = f"{input_label}drawtext={':'.join(filter_parts)}{output_label}"
    
    print(f"[FFmpeg] Watermark text filter: text='{str(raw_text)[:30]}', anchor={anchor}, fontSize={font_size}")
    
    return filter_str


def build_image_watermark_filters(
    wm_input_idx: int,
    input_label: str,
    output_label: str,
    anchor: str,
    padding: int,
    wm_width_px: int,
    opacity: float,
) -> List[str]:
    """
    Scale a watermark image input and overlay it on the video (full duration).
    Expects PNG/WebP with alpha when possible; opacity is applied via colorchannelmixer.
    """
    a = min(max(float(opacity), 0.0), 1.0)
    scale_f = (
        f"[{wm_input_idx}:v]scale={wm_width_px}:-1,format=rgba,"
        f"colorchannelmixer=aa={a}[wm_scaled]"
    )
    pos_x = {
        'top-left': str(padding),
        'top-center': '(W-w)/2',
        'top-right': f'W-w-{padding}',
        'bottom-left': str(padding),
        'bottom-center': '(W-w)/2',
        'bottom-right': f'W-w-{padding}',
    }
    pos_y = {
        'top-left': str(padding),
        'top-center': str(padding),
        'top-right': str(padding),
        'bottom-left': f'H-h-{padding}',
        'bottom-center': f'H-h-{padding}',
        'bottom-right': f'H-h-{padding}',
    }
    x = pos_x.get(anchor, f'W-w-{padding}')
    y = pos_y.get(anchor, f'H-h-{padding}')
    ol = f"{input_label}[wm_scaled]overlay={x}:{y}:format=auto{output_label}"
    return [scale_f, ol]


def rect_to_zoompan_xy(
    rect: Dict[str, Any],
    scaled_w: float,
    scaled_h: float,
) -> tuple:
    """Map normalized cover-space viewport rect to zoompan z/x/y at frame 0."""
    w = max(0.05, min(1.0, float(rect.get('width', 1.0))))
    h = max(0.05, min(1.0, float(rect.get('height', 1.0))))
    x = max(0.0, min(1.0 - w, float(rect.get('x', 0.0))))
    y = max(0.0, min(1.0 - h, float(rect.get('y', 0.0))))
    zoom = max(1.0 / w, 1.0 / h)
    cx = x + w / 2.0
    cy = y + h / 2.0
    visible_w = scaled_w / zoom
    visible_h = scaled_h / zoom
    px = cx * scaled_w - visible_w / 2.0
    py = cy * scaled_h - visible_h / 2.0
    return zoom, px, py


def build_ken_burns_filter(
    segment_index: int,
    duration_frames: int,
    fps: int,
    zoom_start: float = 1.0,
    zoom_end: float = 1.1,
    pan_x: float = 0.0,
    pan_y: float = 0.0,
    width: int = 1920,
    height: int = 1080,
    start_rect: Optional[Dict[str, Any]] = None,
    end_rect: Optional[Dict[str, Any]] = None,
) -> str:
    """
    Build FFmpeg zoompan filter for Ken Burns effect.
    
    Args:
        segment_index: Index of this segment (for input reference)
        duration_frames: Number of frames for this segment
        fps: Output frames per second
        zoom_start: Starting zoom level (1.0 = no zoom)
        zoom_end: Ending zoom level
        pan_x: Pan direction X (-1 to 1, negative = pan left, positive = pan right)
        pan_y: Pan direction Y (-1 to 1, negative = pan up, positive = pan down)
        width: Output width
        height: Output height
    
    Returns:
        FFmpeg filter string for this segment
    """
    scaled_w = width * SCALE_FACTOR
    scaled_h = height * SCALE_FACTOR

    if start_rect and end_rect:
        z0, x0, y0 = rect_to_zoompan_xy(start_rect, scaled_w, scaled_h)
        z1, x1, y1 = rect_to_zoompan_xy(end_rect, scaled_w, scaled_h)
        if duration_frames > 0:
            zoom_expr = f"'{z0}+({z1}-{z0})*on/{duration_frames}'"
            x_expr = f"'{x0}+({x1}-{x0})*on/{duration_frames}'"
            y_expr = f"'{y0}+({y1}-{y0})*on/{duration_frames}'"
        else:
            zoom_expr = f"'{z0}'"
            x_expr = f"'{x0}'"
            y_expr = f"'{y0}'"
    else:
        # Calculate zoom rate per frame
        zoom_diff = zoom_end - zoom_start
        zoom_rate = zoom_diff / duration_frames if duration_frames > 0 else 0
        
        # Zoompan expression for zoom
        zoom_expr = f"'{zoom_start}+{zoom_rate}*on'"
        
        # Pan distance over the duration (as percentage of available headroom)
        pan_headroom_x = (scaled_w - width) / 2
        pan_headroom_y = (scaled_h - height) / 2
        
        pan_per_frame_x = (pan_x * pan_headroom_x) / duration_frames if duration_frames > 0 else 0
        pan_per_frame_y = (pan_y * pan_headroom_y) / duration_frames if duration_frames > 0 else 0
        
        center_x = (scaled_w - width) / 2
        center_y = (scaled_h - height) / 2
        
        x_expr = f"'{center_x}+{pan_per_frame_x}*on'"
        y_expr = f"'{center_y}+{pan_per_frame_y}*on'"
    
    # Build the zoompan filter
    # First scale to 2x for headroom, then apply zoompan
    filter_str = (
        f"[{segment_index}:v]"
        f"scale={scaled_w}:{scaled_h}:force_original_aspect_ratio=increase,"
        f"crop={scaled_w}:{scaled_h},"
        f"zoompan=z={zoom_expr}:x={x_expr}:y={y_expr}:d={duration_frames}:s={width}x{height}:fps={fps}"
        f"[v{segment_index}]"
    )
    
    return filter_str


def resolve_segment_transitions(
    segments: List[Dict[str, Any]],
) -> List[Optional[Tuple[str, float]]]:
    """
    Read the transition into each segment from the job spec.

    Entry i describes how segment i arrives from segment i-1, or None for a
    hard cut. `transitionInSec` is the overlap the previous segment already
    carries in its own duration, so anything longer than either side would
    consume a segment whole and is clamped down.

    A spec written before transitions existed produces all None, which is how
    this renderer has always behaved.
    """
    joins: List[Optional[Tuple[str, float]]] = [None] * len(segments)

    for i in range(1, len(segments)):
        effect = segments[i].get('transitionIn')
        if effect not in XFADE_BY_EFFECT:
            continue
        try:
            requested = float(segments[i].get('transitionInSec') or 0)
            previous_duration = float(segments[i - 1].get('duration', 0) or 0)
            current_duration = float(segments[i].get('duration', 0) or 0)
        except (TypeError, ValueError):
            continue

        duration = min(requested, previous_duration, current_duration)
        if duration <= MIN_TRANSITION_SEC:
            continue
        joins[i] = (effect, duration)

    return joins


def build_xfade_video_chain(
    segments: List[Dict[str, Any]],
    joins: List[Optional[Tuple[str, float]]],
    fps: int,
) -> Tuple[List[str], str, float]:
    """
    Chain the per-segment [v*] streams into one, fading where asked to.

    Runs of segments joined by cuts are concatenated as before; only the joins
    that actually dissolve or fade cost an `xfade`, which overlaps its two
    sides and therefore shortens the result by the transition's length. That
    length is exactly the overlap the timeline built into the outgoing
    segment's duration, so the picture lands back on the soundtrack.

    Returns the extra filter strings, the label holding the finished video,
    and its duration.
    """
    filter_parts: List[str] = []

    # xfade will not touch streams whose timebase, rate or pixel format differ,
    # and needs both sides to end — zoompan on a looped still does not.
    for i, segment in enumerate(segments):
        duration = float(segment.get('duration', 5) or 0)
        filter_parts.append(
            f"[v{i}]settb=AVTB,fps={fps},format=yuv420p,"
            f"trim=duration={duration:.4f},setpts=PTS-STARTPTS[n{i}]"
        )

    groups: List[List[int]] = []
    for i in range(len(segments)):
        if i > 0 and joins[i] is not None:
            groups.append([i])
        elif groups:
            groups[-1].append(i)
        else:
            groups.append([i])

    group_labels: List[str] = []
    group_durations: List[float] = []
    for group_index, members in enumerate(groups):
        group_durations.append(
            sum(float(segments[i].get('duration', 5) or 0) for i in members)
        )
        if len(members) == 1:
            group_labels.append(f"[n{members[0]}]")
            continue
        inputs = ''.join(f"[n{i}]" for i in members)
        filter_parts.append(
            f"{inputs}concat=n={len(members)}:v=1:a=0[g{group_index}]"
        )
        group_labels.append(f"[g{group_index}]")

    current = group_labels[0]
    total_duration = group_durations[0]

    for group_index in range(1, len(groups)):
        join = joins[groups[group_index][0]]
        effect, requested = join  # type: ignore[misc]
        duration = min(requested, total_duration, group_durations[group_index])
        if duration <= MIN_TRANSITION_SEC:
            # Nothing left to fade across; fall back to butting them together.
            filter_parts.append(
                f"{current}{group_labels[group_index]}concat=n=2:v=1:a=0[x{group_index}]"
            )
            current = f"[x{group_index}]"
            total_duration += group_durations[group_index]
            continue

        offset = max(0.0, total_duration - duration)
        filter_parts.append(
            f"{current}{group_labels[group_index]}"
            f"xfade=transition={XFADE_BY_EFFECT[effect]}:"
            f"duration={duration:.4f}:offset={offset:.4f}[x{group_index}]"
        )
        current = f"[x{group_index}]"
        total_duration += group_durations[group_index] - duration

    return filter_parts, current, total_duration


def build_ffmpeg_command(
    segments: List[Dict[str, Any]],
    audio_clips: List[Dict[str, Any]],
    output_path: str,
    resolution: str = '1080p',
    fps: int = 24,
    temp_dir: str = '/tmp',
) -> List[str]:
    """
    Build complete FFmpeg command for video rendering.
    
    Args:
        segments: List of video segments with image paths and Ken Burns settings
        audio_clips: List of audio clips with paths and timing
        output_path: Path for output MP4 file
        resolution: Output resolution ('720p', '1080p', '4K')
        fps: Output frames per second
        temp_dir: Directory containing downloaded assets
    
    Returns:
        FFmpeg command as list of arguments
    """
    res = RESOLUTIONS.get(resolution, RESOLUTIONS['1080p'])
    width, height = res['width'], res['height']
    
    cmd = ['ffmpeg', '-y']  # -y = overwrite output
    
    # Add input files (images)
    for i, segment in enumerate(segments):
        image_path = os.path.join(temp_dir, 'assets', segment['localFile'])
        cmd.extend(['-loop', '1', '-i', image_path])
    
    # Add audio input files
    audio_inputs_start = len(segments)
    for i, clip in enumerate(audio_clips):
        audio_path = os.path.join(temp_dir, 'assets', clip['localFile'])
        cmd.extend(['-i', audio_path])
    
    # Build filter complex
    filter_parts = []
    video_concat_inputs = []
    
    # Video filters with Ken Burns
    for i, segment in enumerate(segments):
        duration = segment.get('duration', 5)
        duration_frames = int(duration * fps)
        
        # Ken Burns settings
        kb = segment.get('kenBurns', {})
        zoom_start = kb.get('zoomStart', 1.0)
        zoom_end = kb.get('zoomEnd', 1.05)
        pan_x = kb.get('panX', 0.0)
        pan_y = kb.get('panY', 0.0)
        start_rect = kb.get('startRect')
        end_rect = kb.get('endRect')
        
        filter_str = build_ken_burns_filter(
            segment_index=i,
            duration_frames=duration_frames,
            fps=fps,
            zoom_start=zoom_start,
            zoom_end=zoom_end,
            pan_x=pan_x,
            pan_y=pan_y,
            width=width,
            height=height,
            start_rect=start_rect,
            end_rect=end_rect,
        )
        filter_parts.append(filter_str)
        video_concat_inputs.append(f"[v{i}]")
    
    # Join the video segments. A spec with no transitions concatenates exactly
    # as it always has; one that asks for a dissolve or a fade goes through
    # xfade instead, which is only available on a rebuilt container.
    joins = resolve_segment_transitions(segments)
    total_duration = sum(float(seg.get('duration', 5) or 0) for seg in segments)

    if any(join is not None for join in joins) and len(segments) > 1:
        transition_count = sum(1 for join in joins if join is not None)
        print(f"[FFmpeg] Applying {transition_count} segment transition(s) via xfade")
        chain_parts, video_output, total_duration = build_xfade_video_chain(
            segments, joins, fps
        )
        filter_parts.extend(chain_parts)
    elif len(video_concat_inputs) > 1:
        concat_filter = f"{''.join(video_concat_inputs)}concat=n={len(segments)}:v=1:a=0[outv]"
        filter_parts.append(concat_filter)
        video_output = "[outv]"
    else:
        video_output = "[v0]"
    
    # Audio mixing (if we have audio clips)
    if audio_clips:
        # Build audio mix with proper timing using adelay
        audio_mix_inputs = []
        for i, clip in enumerate(audio_clips):
            input_idx = audio_inputs_start + i
            delay_ms = int(clip.get('startTime', 0) * 1000)
            volume = clip.get('volume', 1.0)
            pr = clip.get('playbackRate', 1.0) or 1.0
            tempo = build_atempo_filter_chain(float(pr))
            chain = (
                audio_source_window_filters(clip)
                + explicit_audio_duration_filters(clip)
                + audio_fade_filters(clip)
            )
            chain.append(f"adelay={delay_ms}|{delay_ms}")
            if tempo:
                chain.append(tempo)
            chain.extend(narration_bass_filters(clip))
            chain.append(f"volume={volume}")
            chain.append("aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo")
            audio_filter = f"[{input_idx}:a]{','.join(chain)}[a{i}]"
            filter_parts.append(audio_filter)
            audio_mix_inputs.append(f"[a{i}]")
        
        # Mix all audio tracks
        if len(audio_mix_inputs) > 1:
            mix_filter = f"{''.join(audio_mix_inputs)}amix=inputs={len(audio_clips)}:duration=longest:normalize=0[outa]"
            filter_parts.append(mix_filter)
            audio_output = "[outa]"
        else:
            audio_output = "[a0]"
    else:
        audio_output = None
    
    # Add filter complex to command
    if filter_parts:
        cmd.extend(['-filter_complex', ';'.join(filter_parts)])
    
    # Map outputs
    cmd.extend(['-map', video_output])
    if audio_output:
        cmd.extend(['-map', audio_output])
    
    # Output settings (uses NVIDIA L4 h264_nvenc when available, automatic libx264 fallback)
    cmd.extend(build_video_encode_args(encode_quality='delivery'))
    
    if audio_output:
        cmd.extend([
            '-c:a', 'aac',
            '-b:a', '192k',
        ])
    
    # Set output duration based on total video length
    cmd.extend(['-t', str(total_duration)])
    
    # Output file
    cmd.append(output_path)
    
    return cmd


def run_ffmpeg(cmd: List[str], timeout: int = 3600) -> bool:
    """
    Execute FFmpeg command with progress logging.
    
    Args:
        cmd: FFmpeg command as list of arguments
        timeout: Maximum execution time in seconds
    
    Returns:
        True if successful, False otherwise
    """
    print(f"[FFmpeg] Running command: {' '.join(cmd[:10])}...")
    
    try:
        result = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            timeout=timeout,
        )
        
        if result.returncode != 0:
            print(f"[FFmpeg] Error: {result.stderr}")
            fallback_cmd = fallback_nvenc_cmd_to_libx264(cmd)
            if fallback_cmd is not None:
                print("[FFmpeg] NVENC encode failed; automatically falling back to CPU libx264...")
                retry = subprocess.run(
                    fallback_cmd,
                    capture_output=True,
                    text=True,
                    timeout=timeout,
                )
                if retry.returncode == 0:
                    print("[FFmpeg] Fallback CPU libx264 render completed successfully")
                    return True
                print(f"[FFmpeg] Fallback CPU libx264 error: {retry.stderr}")
            return False
        
        print("[FFmpeg] Render completed successfully")
        return True
        
    except subprocess.TimeoutExpired:
        print(f"[FFmpeg] Timeout after {timeout} seconds")
        return False
    except Exception as e:
        print(f"[FFmpeg] Exception: {e}")
        return False


# ============================================================================
# Video Concatenation Functions (for scene-level renders)
# ============================================================================

def resolve_encode_settings(encode_quality: Optional[str]) -> Tuple[str, str]:
    """Return libx264 preset and CRF. Unknown values fall back to delivery."""
    quality = encode_quality if encode_quality in ENCODE_QUALITY_SETTINGS else 'delivery'
    spec = ENCODE_QUALITY_SETTINGS[quality]
    return spec['preset'], spec['crf']


def parse_frame_rate(rate: Any) -> Optional[float]:
    """Parse an ffprobe frame rate (`24/1`, `30000/1001`, or a number)."""
    if rate is None:
        return None
    if isinstance(rate, (int, float)):
        value = float(rate)
        return value if value > 0 else None
    text = str(rate).strip()
    if not text or text == '0/0':
        return None
    if '/' in text:
        num, den = text.split('/', 1)
        try:
            numerator = float(num)
            denominator = float(den)
        except ValueError:
            return None
        if denominator == 0:
            return None
        value = numerator / denominator
        return value if value > 0 else None
    try:
        value = float(text)
    except ValueError:
        return None
    return value if value > 0 else None


def _rates_match(left: float, right: float) -> bool:
    return abs(left - right) <= FPS_MATCH_TOLERANCE


def clamp_video_playback_rate(value: Any) -> float:
    """Picture speed. Matches the Mixer range of 0.5–1.5. Invalid values stay at 1."""
    try:
        rate = float(value)
    except (TypeError, ValueError):
        return 1.0
    if rate != rate or rate <= 0:
        return 1.0
    return min(1.5, max(0.5, rate))


def _segment_video_filter_reason(segment: Dict[str, Any]) -> Optional[str]:
    """Reason this beat needs a video filter, or None when the frames can be copied."""
    if segment.get('assetType') == 'image':
        return 'still image segment'
    if abs(clamp_video_playback_rate(segment.get('playbackRate')) - 1.0) > 0.001:
        return 'playback rate'
    trim_in = float(segment.get('videoTrimInSec') or 0)
    if trim_in > 0.001 or segment.get('videoTrimOutSec') is not None:
        return 'trim'
    pre_hold = float(segment.get('preSegmentHoldSec') or 0)
    if pre_hold > 0.001:
        return 'pre-segment hold'
    pause = float(segment.get('pauseDuration') or 0)
    if pause > 0.001:
        return 'pause'
    if clamp_watermark_crop_percent(segment.get('watermarkCropPercent')) is not None:
        return 'watermark crop'
    if clamp_punch_in_scale(segment.get('punchInScale')) is not None and not is_composite_uploaded_layout(segment):
        return 'retention punch-in'
    if segment.get('portraitFramingMode') in PORTRAIT_REFRAME_MODES:
        return 'portrait reframe'
    return None


def _audio_signature(probe: Optional[Dict[str, Any]]) -> Optional[Tuple[str, int, int]]:
    if not probe or not probe.get('audio_codec'):
        return None
    return (
        str(probe.get('audio_codec')),
        int(probe.get('sample_rate') or 0),
        int(probe.get('channels') or 0),
    )


def video_stream_copy_block_reason(
    video_segments: List[Dict[str, Any]],
    probes: List[Optional[Dict[str, Any]]],
    resolution: str = '1080p',
    fps: int = 24,
    aspect_ratio: str = '16:9',
    text_overlays: Optional[List[Dict[str, Any]]] = None,
    watermark: Optional[Dict[str, Any]] = None,
    include_segment_audio: bool = True,
    scene_end_transition: Optional[Dict[str, Any]] = None,
    scene_intro_transition: Optional[Dict[str, Any]] = None,
    portrait_framing_mode: Optional[str] = None,
    sidechain_duck_music: bool = False,
) -> Optional[str]:
    """
    First reason the concat demuxer cannot copy video.

    None means every beat shares codec, pixel format, frame rate, and size,
    that size matches the requested resolution, and no video filter or
    per-segment audio rebuild is required.
    """
    if not video_segments:
        return 'no segments'
    if aspect_ratio == '9:16' and (
        portrait_framing_mode in PORTRAIT_REFRAME_MODES
        or any(is_composite_uploaded_layout(seg) for seg in video_segments)
    ):
        return 'portrait reframe'
    if sidechain_duck_music:
        return 'sidechain music ducking'
    intro_effect = (scene_intro_transition or {}).get('effect')
    try:
        intro_dur = float((scene_intro_transition or {}).get('durationSec') or 0)
    except (TypeError, ValueError):
        intro_dur = 0.0
    if intro_effect == 'fade_in' and intro_dur >= 0.05:
        return 'scene intro transition'
    end_effect = (scene_end_transition or {}).get('effect')
    if end_effect in ('fade', 'dissolve'):
        return 'scene end transition'
    if any(segment.get('transitionIn') in ('fade', 'dissolve') for segment in video_segments):
        return 'shot join'
    if len(probes) != len(video_segments):
        return 'probe count'
    if text_overlays:
        return 'text overlay'
    if watermark and watermark.get('type'):
        return 'watermark'

    target_w, target_h = resolve_output_size(resolution, aspect_ratio)
    target_fps = float(fps)
    reference: Optional[Tuple[str, str, float]] = None

    for index, (segment, probe) in enumerate(zip(video_segments, probes)):
        filter_reason = _segment_video_filter_reason(segment)
        if filter_reason:
            return f'segment {index} {filter_reason}'
        if not probe:
            return f'segment {index} probe failed'
        codec = probe.get('codec')
        width = probe.get('width')
        height = probe.get('height')
        pix_fmt = probe.get('pix_fmt')
        rate = probe.get('fps')
        if not codec or not width or not height or not pix_fmt or rate is None:
            return f'segment {index} incomplete probe'
        if int(width) != target_w or int(height) != target_h:
            return (
                f'segment {index} resolution {int(width)}x{int(height)} '
                f'!= {target_w}x{target_h}'
            )
        if not _rates_match(float(rate), target_fps):
            return f'segment {index} fps {rate} != {target_fps}'
        signature = (str(codec), str(pix_fmt), float(rate))
        if reference is None:
            reference = signature
        elif signature[0] != reference[0] or signature[1] != reference[1] or not _rates_match(signature[2], reference[2]):
            return f'segment {index} does not match segment 0'

        source = segment.get('audioSource', 'original')
        if include_segment_audio and source == 'voiceover':
            return f'segment {index} voiceover'
        if include_segment_audio and source not in ('original', 'none'):
            return f'segment {index} audio source {source}'

    if include_segment_audio:
        sources = [segment.get('audioSource', 'original') for segment in video_segments]
        if len(set(sources)) > 1:
            return 'mixed per-segment audio sources'
        if sources and sources[0] == 'none':
            return 'muted segment audio'
        volumes = [float(segment.get('audioVolume', 1.0)) for segment in video_segments]
        if volumes and max(volumes) - min(volumes) > 1e-4:
            return 'per-segment volume'

    signatures = [_audio_signature(probe) for probe in probes]
    if include_segment_audio and any(signature is None for signature in signatures):
        return 'missing segment audio'
    if len({repr(signature) for signature in signatures}) > 1:
        return 'audio streams differ'
    return None


def full_stream_copy_block_reason(
    video_segments: List[Dict[str, Any]],
    probes: List[Optional[Dict[str, Any]]],
    audio_clips: Optional[List[Dict[str, Any]]] = None,
    include_segment_audio: bool = True,
    segment_audio_volume: float = 1.0,
    loudness_target: Optional[str] = None,
) -> Optional[str]:
    """
    Extra reason `-c copy` cannot keep audio as well as video.

    None means the concat demuxer can copy both streams. A reason here still
    allows video copy with an audio re-encode when video copy itself is allowed.
    """
    if resolve_loudnorm_filter(loudness_target) is not None:
        return 'loudness target'
    if audio_clips:
        return 'overlay audio'
    if not include_segment_audio:
        return 'segment audio excluded'
    try:
        global_volume = float(segment_audio_volume)
    except (TypeError, ValueError):
        global_volume = 1.0
    if abs(global_volume - 1.0) > 1e-4:
        return 'segment audio volume'
    for index, segment in enumerate(video_segments):
        if segment.get('audioSource', 'original') != 'original':
            return f'segment {index} audio source'
        if abs(float(segment.get('audioVolume', 1.0)) - 1.0) > 1e-4:
            return f'segment {index} volume'
    for index, probe in enumerate(probes):
        if _audio_signature(probe) is None:
            return f'segment {index} missing audio stream'
    return None


def _clip_seconds(clip: Dict[str, Any], key: str) -> float:
    try:
        return max(0.0, float(clip.get(key) or 0))
    except (TypeError, ValueError):
        return 0.0


def _segment_output_duration(segment: Dict[str, Any]) -> float:
    pre_hold = max(0.0, float(segment.get('preSegmentHoldSec') or 0))
    pause = max(0.0, float(segment.get('pauseDuration') or 0))
    if segment.get('assetType') == 'image':
        motion_wall = max(0.1, float(segment.get('duration') or 0))
        return pre_hold + motion_wall + pause
    trim_in = float(segment.get('videoTrimInSec') or 0)
    raw_out = segment.get('videoTrimOutSec')
    rate = clamp_video_playback_rate(segment.get('playbackRate'))
    if raw_out is not None:
        play = max(0.0, float(raw_out) - trim_in)
        motion_wall = play / rate
    else:
        # segment['duration'] from toSceneRenderVideoSegment is already motion wall time
        motion_wall = max(0.0, float(segment.get('duration') or 0))
    return pre_hold + motion_wall + pause


def apply_scene_intro_transition(
    video_label: str,
    transition: Optional[Dict[str, Any]],
    video_duration: float,
) -> Tuple[str, List[str]]:
    """Fade in from black at scene opening when authored in Mixer."""
    effect = (transition or {}).get('effect') or 'cut'
    try:
        duration = float((transition or {}).get('durationSec') or 0)
    except (TypeError, ValueError):
        duration = 0.0
    if effect != 'fade_in' or duration < 0.05 or video_duration <= 0:
        return video_label, []
    fade_d = min(duration, video_duration)
    return "[sceneintro]", [
        f"{video_label}fade=t=in:st=0:d={fade_d:.3f}:color=black[sceneintro]"
    ]


def apply_scene_end_transition(
    video_label: str,
    transition: Optional[Dict[str, Any]],
    video_duration: float,
    width: int,
    height: int,
    fps: int,
    next_input_idx: Optional[int],
) -> Tuple[str, List[str]]:
    """Fade to black (plus hold) or crossfade the next opening frame."""
    effect = (transition or {}).get('effect') or 'cut'
    try:
        duration = float((transition or {}).get('durationSec') or 0)
    except (TypeError, ValueError):
        duration = 0.0
    try:
        hold = float((transition or {}).get('holdSec') or 0)
    except (TypeError, ValueError):
        hold = 0.0
    if effect == 'cut' or duration < 0.05 or video_duration <= 0:
        return video_label, []
    if effect == 'dissolve' and next_input_idx is not None:
        offset = max(0.0, video_duration - duration)
        parts = [
            (
                f"[{next_input_idx}:v]scale={width}:{height}:force_original_aspect_ratio=decrease,"
                f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black,fps={fps},setsar=1,format=yuv420p[nextv]"
            ),
            (
                f"{video_label}[nextv]xfade=transition=fade:duration={duration:.3f}:"
                f"offset={offset:.3f}[sceneend]"
            ),
        ]
        return "[sceneend]", parts
    fade_d = min(duration, video_duration)
    start = max(0.0, video_duration - fade_d)
    parts = [
        f"{video_label}fade=t=out:st={start:.3f}:d={fade_d:.3f}:color=black[sceneend]"
    ]
    label = "[sceneend]"
    if hold >= 0.05:
        parts.append(
            f"{label}tpad=stop_mode=add:stop_duration={hold:.3f}:color=black[scenehold]"
        )
        label = "[scenehold]"
    return label, parts


def explicit_audio_duration_filters(clip: Dict[str, Any]) -> List[str]:
    """Trim only when the caller set a duration. A missing duration plays the file."""
    try:
        trim = float(clip.get('trimStart') or 0)
    except (TypeError, ValueError):
        trim = 0.0
    if trim >= 0.001:
        return []
    if 'duration' not in clip or clip.get('duration') is None:
        return []
    try:
        duration = float(clip.get('duration'))
    except (TypeError, ValueError):
        return []
    if duration <= 0.001:
        return []
    return [f'atrim=duration={duration:.3f}', 'asetpts=PTS-STARTPTS']


def audio_source_window_filters(clip: Dict[str, Any]) -> List[str]:
    """Trim into the source so a per-shot slice continues the same cue."""
    try:
        trim = float(clip.get('trimStart') or 0)
    except (TypeError, ValueError):
        trim = 0.0
    if trim < 0.001:
        return []
    try:
        duration = float(clip.get('duration') or 0)
    except (TypeError, ValueError):
        duration = 0.0
    parts = [f'atrim=start={trim:.3f}']
    if duration > 0.001:
        parts.append(f'atrim=end={trim + duration:.3f}')
    parts.append('asetpts=PTS-STARTPTS')
    return parts


def narration_bass_filters(clip: Dict[str, Any]) -> List[str]:
    """Low-shelf on narration so the voice has body under the mix (opt-out via warmBroadcastEq=False)."""
    if clip.get('type') != 'narration':
        return []
    if clip.get('warmBroadcastEq') is False:
        return []
    return ['bass=g=6:f=120:w=0.5']


def audio_fade_filters(clip: Dict[str, Any]) -> List[str]:
    """afade in/out on the clip's own timeline, before adelay shifts it."""
    fade_in = _clip_seconds(clip, 'fadeInSec')
    fade_out = _clip_seconds(clip, 'fadeOutSec')
    duration = _clip_seconds(clip, 'duration')
    parts: List[str] = []
    if fade_in >= 0.05:
        fade_in_d = min(fade_in, duration) if duration > 0 else fade_in
        parts.append(f'afade=t=in:st=0:d={fade_in_d:.3f}')
    if fade_out >= 0.05 and duration > fade_out:
        start = max(0.0, duration - fade_out)
        parts.append(f'afade=t=out:st={start:.3f}:d={fade_out:.3f}')
    return parts


def _overlay_audio_filter(input_idx: int, clip: Dict[str, Any], label: str) -> str:
    delay_ms = int(float(clip.get('startTime', 0) or 0) * 1000)
    volume = clip.get('volume', 1.0)
    playback_rate = clip.get('playbackRate', 1.0) or 1.0
    tempo = build_atempo_filter_chain(float(playback_rate))
    chain = (
        audio_source_window_filters(clip)
        + explicit_audio_duration_filters(clip)
        + audio_fade_filters(clip)
    )
    chain.append(f'adelay={delay_ms}|{delay_ms}')
    if tempo:
        chain.append(tempo)
    chain.extend(narration_bass_filters(clip))
    chain.append(f'volume={volume}')
    chain.append('aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo')
    return f'[{input_idx}:a]{",".join(chain)}{label}'


def write_concat_list(paths: List[str], list_path: str) -> None:
    """Write an FFmpeg concat-demuxer list. Paths are escaped for single quotes."""
    with open(list_path, 'w', encoding='utf-8') as handle:
        for path in paths:
            escaped = path.replace("'", r"'\''")
            handle.write(f"file '{escaped}'\n")


def build_stream_copy_ffmpeg_command(
    concat_list_path: str,
    audio_clips: List[Dict[str, Any]],
    output_path: str,
    temp_dir: str,
    include_segment_audio: bool = True,
    segment_audio_volume: float = 1.0,
    segment_audio_gain: float = 1.0,
    full_copy: bool = False,
    loudness_target: Optional[str] = None,
) -> List[str]:
    """
    Concat with the demuxer.

    `full_copy` copies video and audio. Otherwise video is copied and audio is
    mixed/re-encoded (or dropped).
    """
    if full_copy:
        return [
            'ffmpeg', '-y',
            '-f', 'concat', '-safe', '0', '-i', concat_list_path,
            '-c', 'copy',
            '-movflags', '+faststart',
            output_path,
        ]

    cmd = ['ffmpeg', '-y', '-f', 'concat', '-safe', '0', '-i', concat_list_path]
    for clip in audio_clips:
        audio_path = os.path.join(temp_dir, 'assets', clip['localFile'])
        cmd.extend(['-i', audio_path])

    filter_parts: List[str] = []
    mix_inputs: List[str] = []
    if include_segment_audio:
        try:
            global_volume = float(segment_audio_volume)
        except (TypeError, ValueError):
            global_volume = 1.0
        applied = global_volume * float(segment_audio_gain)
        filter_parts.append(
            f'[0:a]volume={applied},'
            'aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo[src_audio]'
        )
        mix_inputs.append('[src_audio]')

    for index, clip in enumerate(audio_clips):
        label = f'[overlay_a{index}]'
        filter_parts.append(_overlay_audio_filter(1 + index, clip, label))
        mix_inputs.append(label)

    if len(mix_inputs) > 1:
        filter_parts.append(
            f'{"".join(mix_inputs)}amix=inputs={len(mix_inputs)}:duration=longest:normalize=0[outa]'
        )
        audio_output = '[outa]'
    elif len(mix_inputs) == 1:
        audio_output = mix_inputs[0]
    else:
        audio_output = None

    loudnorm_str = resolve_loudnorm_filter(loudness_target)
    if audio_output and loudnorm_str:
        filter_parts.append(f'{audio_output}{loudnorm_str}[loudnorma]')
        audio_output = '[loudnorma]'

    if filter_parts:
        cmd.extend(['-filter_complex', ';'.join(filter_parts)])

    cmd.extend(['-map', '0:v', '-c:v', 'copy'])
    if audio_output:
        cmd.extend(['-map', audio_output, '-c:a', 'aac', '-b:a', '192k'])
    else:
        cmd.append('-an')
    cmd.extend(['-movflags', '+faststart', output_path])
    return cmd


def shot_join_fade_filters(index: int, segments: List[Dict[str, Any]]) -> List[str]:
    """Fade to black on the edges of a shot. Length stays the same."""
    segment = segments[index]
    duration = _segment_output_duration(segment)
    filters: List[str] = []

    def seconds(row: Dict[str, Any]) -> float:
        try:
            return max(0.0, float(row.get('transitionInSec') or 0))
        except (TypeError, ValueError):
            return 0.0

    incoming_sec = seconds(segment)
    if segment.get('transitionIn') == 'fade' and incoming_sec >= MIN_TRANSITION_SEC and duration > incoming_sec:
        filters.append(f"fade=t=in:st=0:d={min(incoming_sec, duration):.4f}:color=black")

    if index + 1 < len(segments) and segments[index + 1].get('transitionIn') == 'fade':
        out_sec = seconds(segments[index + 1])
        if out_sec >= MIN_TRANSITION_SEC and duration > out_sec:
            start = max(0.0, duration - out_sec)
            filters.append(f"fade=t=out:st={start:.4f}:d={min(out_sec, duration):.4f}:color=black")
    return filters


def apply_same_length_dissolves(
    filter_parts: List[str],
    segments: List[Dict[str, Any]],
) -> List[str]:
    """
    Blend the opening of a shot over the end of the previous one.

    The previous shot stays its full length and the incoming shot still plays
    from its first frame afterwards, so the soundtrack does not move.
    """
    labels = [f"[v{i}]" for i in range(len(segments))]
    for i in range(1, len(segments)):
        if segments[i].get('transitionIn') != 'dissolve':
            continue
        try:
            requested = float(segments[i].get('transitionInSec') or 0)
        except (TypeError, ValueError):
            continue
        prev_dur = _segment_output_duration(segments[i - 1])
        next_dur = _segment_output_duration(segments[i])
        sec = min(requested, prev_dur, next_dur)
        body = prev_dur - sec
        if sec < MIN_TRANSITION_SEC or body < MIN_TRANSITION_SEC:
            continue
        filter_parts.append(f"{labels[i - 1]}split[jpa{i}][jpb{i}]")
        filter_parts.append(f"{labels[i]}split[jna{i}][jnb{i}]")
        filter_parts.append(
            f"[jpa{i}]trim=duration={body:.4f},setpts=PTS-STARTPTS[jbody{i}]"
        )
        filter_parts.append(
            f"[jpb{i}]trim=start={body:.4f}:duration={sec:.4f},setpts=PTS-STARTPTS[jtail{i}]"
        )
        filter_parts.append(
            f"[jnb{i}]trim=duration={sec:.4f},setpts=PTS-STARTPTS,format=yuva420p,"
            f"fade=t=in:st=0:d={sec:.4f}:alpha=1[jhead{i}]"
        )
        filter_parts.append(f"[jtail{i}][jhead{i}]overlay=format=auto[jblend{i}]")
        filter_parts.append(f"[jbody{i}][jblend{i}]concat=n=2:v=1:a=0[jprev{i}]")
        labels[i - 1] = f"[jprev{i}]"
        labels[i] = f"[jna{i}]"
    return labels


def build_concat_ffmpeg_command(
    video_segments: List[Dict[str, Any]],
    audio_clips: List[Dict[str, Any]],
    output_path: str,
    resolution: str = '1080p',
    fps: int = 24,
    temp_dir: str = '/tmp',
    include_segment_audio: bool = True,
    segment_audio_volume: float = 1.0,
    text_overlays: Optional[List[Dict[str, Any]]] = None,
    watermark: Optional[Dict[str, Any]] = None,
    encode_quality: Optional[str] = None,
    scene_end_transition: Optional[Dict[str, Any]] = None,
    aspect_ratio: str = '16:9',
    scene_intro_transition: Optional[Dict[str, Any]] = None,
    loudness_target: Optional[str] = None,
    probes: Optional[List[Optional[Dict[str, Any]]]] = None,
    portrait_framing_mode: Optional[str] = None,
    sidechain_duck_music: bool = False,
) -> List[str]:
    """
    Build FFmpeg command for concatenating video segments with audio mixing.
    
    This is used for scene-level renders where we already have MP4 segments
    and need to concatenate them with audio tracks.
    
    Args:
        video_segments: List of video segments with paths and timing
        audio_clips: List of audio clips with paths and timing
        output_path: Path for output MP4 file
        resolution: Output resolution ('720p', '1080p', '4K')
        fps: Output frames per second
        temp_dir: Directory containing downloaded assets
        include_segment_audio: Whether to include audio from video segments
        segment_audio_volume: Volume level for segment audio (0.0 to 1.0)
        text_overlays: List of text overlays to burn into the video
        watermark: Watermark specification to burn into the video
        encode_quality: 'delivery' (medium/CRF 23) or 'draft' (veryfast/CRF 28)
    
    Returns:
        FFmpeg command as list of arguments
    """
    preset, crf = resolve_encode_settings(encode_quality)
    width, height = resolve_output_size(resolution, aspect_ratio)
    
    cmd = ['ffmpeg', '-y']  # -y = overwrite output
    
    # Add input files (videos or hybrid still images)
    for i, segment in enumerate(video_segments):
        video_path = os.path.join(temp_dir, 'assets', segment['localFile'])
        if segment.get('assetType') == 'image':
            seg_total_dur = max(0.1, _segment_output_duration(segment))
            cmd.extend(['-loop', '1', '-framerate', str(fps), '-t', f'{seg_total_dur:.3f}', '-i', video_path])
        else:
            cmd.extend(['-i', video_path])
    
    # Track input indices
    video_input_count = len(video_segments)
    
    # Add voiceover input files for segments that use voiceover
    voiceover_input_map = {}  # Maps segment index to input index
    for i, segment in enumerate(video_segments):
        audio_source = segment.get('audioSource', 'original')
        voiceover_file = segment.get('voiceoverLocalFile')
        if audio_source == 'voiceover' and voiceover_file:
            voiceover_path = os.path.join(temp_dir, 'assets', voiceover_file)
            cmd.extend(['-i', voiceover_path])
            voiceover_input_map[i] = video_input_count + len(voiceover_input_map)
    
    vo_count = len(voiceover_input_map)
    base_after_videos = video_input_count + vo_count
    wm_input_idx = None
    if (
        watermark
        and watermark.get('type') == 'image'
        and watermark.get('localFile')
    ):
        wm_path = os.path.join(temp_dir, 'assets', watermark['localFile'])
        cmd.extend(['-i', wm_path])
        wm_input_idx = base_after_videos
    
    # Add overlay audio input files (music, sfx, etc.) — after video, voiceover, optional watermark image
    audio_inputs_start = base_after_videos + (1 if wm_input_idx is not None else 0)
    for i, clip in enumerate(audio_clips):
        audio_path = os.path.join(temp_dir, 'assets', clip['localFile'])
        cmd.extend(['-i', audio_path])

    next_frame_idx = None
    end_effect = (scene_end_transition or {}).get('effect')
    next_file = (scene_end_transition or {}).get('localFile')
    try:
        end_duration = float((scene_end_transition or {}).get('durationSec') or 0)
    except (TypeError, ValueError):
        end_duration = 0.0
    if end_effect == 'dissolve' and next_file and end_duration >= 0.05:
        next_path = os.path.join(temp_dir, 'assets', next_file)
        cmd.extend(['-loop', '1', '-t', f'{end_duration:.3f}', '-i', next_path])
        next_frame_idx = audio_inputs_start + len(audio_clips)
    
    # Build filter complex
    filter_parts = []
    
    # Scale and normalize all video inputs, and optionally prepare audio from each segment
    video_concat_inputs = []
    segment_audio_streams = []  # Track audio streams with their per-segment settings

    if not include_segment_audio:
        for segment in video_segments:
            segment['audioSource'] = 'none'

    has_embed_audio = include_segment_audio and any(
        segment.get('audioSource', 'original') in ('original', 'voiceover')
        for segment in video_segments
    )
    
    for i, segment in enumerate(video_segments):
        is_still = segment.get('assetType') == 'image'
        pre_hold = max(0.0, float(segment.get('preSegmentHoldSec') or 0))
        pause_duration = max(0.0, float(segment.get('pauseDuration', 0) or 0))
        apad_str = f",apad=pad_dur={pause_duration}" if pause_duration > 0 else ""
        adelay_ms = int(round(pre_hold * 1000))
        adelay_str = f",adelay={adelay_ms}|{adelay_ms}" if adelay_ms > 0 else ""

        fade_suffix = "".join(f",{part}" for part in shot_join_fade_filters(i, video_segments))
        playback_rate = clamp_video_playback_rate(segment.get('playbackRate'))

        if is_still:
            seg_total_dur = max(0.1, _segment_output_duration(segment))
            use_push = (segment.get('holdStyle') == 'push') or (
                pre_hold > 0.05 and segment.get('preHoldStyle') == 'push'
            )
            if use_push:
                duration_frames = max(1, int(round(seg_total_dur * fps)))
                kb_raw = build_ken_burns_filter(
                    segment_index=i,
                    duration_frames=duration_frames,
                    fps=fps,
                    zoom_start=1.0,
                    zoom_end=1.03,
                    pan_x=0.0,
                    pan_y=0.0,
                    width=width,
                    height=height,
                )
                kb_prefix = kb_raw[:-len(f"[v{i}]")]
                filter_str = (
                    f"{kb_prefix},trim=duration={seg_total_dur:.4f},setpts=PTS-STARTPTS,"
                    f"setsar=1,format=yuv420p{fade_suffix}[v{i}]"
                )
            else:
                filter_str = (
                    f"[{i}:v]scale={width}:{height}:force_original_aspect_ratio=decrease,"
                    f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black,"
                    f"fps={fps},setsar=1,format=yuv420p,"
                    f"trim=duration={seg_total_dur:.4f},setpts=PTS-STARTPTS{fade_suffix}[v{i}]"
                )
        else:
            tpad_clauses = []
            if pre_hold > 0.001:
                tpad_clauses.append(f"start_mode=clone:start_duration={pre_hold:.3f}")
            if pause_duration > 0.001:
                tpad_clauses.append(f"stop_mode=clone:stop_duration={pause_duration}")
            tpad_str = f",tpad={':'.join(tpad_clauses)},setpts=PTS-STARTPTS" if tpad_clauses else ""

            crop_filter = build_frame_crop_filter(segment.get('watermarkCropPercent'))
            punch_filter = (
                ""
                if is_composite_uploaded_layout(segment)
                else build_punch_in_filter(segment.get('punchInScale'))
            )

            trim_in = float(segment.get('videoTrimInSec') or 0)
            raw_trim_out = segment.get('videoTrimOutSec')
            trim_filter = ""
            if trim_in > 0.001 or raw_trim_out is not None:
                end_clause = f":end={float(raw_trim_out)}" if raw_trim_out is not None else ""
                trim_filter = f"trim=start={trim_in}{end_clause},"

            speed_filter = ""
            if abs(playback_rate - 1.0) > 0.001:
                speed_filter = f"setpts=PTS/{playback_rate:.4f},"

            framing_mode = (
                resolve_portrait_framing_mode(segment, portrait_framing_mode)
                if aspect_ratio == '9:16'
                else 'letterbox'
            )

            pre_chain = f"[{i}:v]{trim_filter}setpts=PTS-STARTPTS,{speed_filter}{crop_filter}{punch_filter}"
            if aspect_ratio == '9:16' and framing_mode == 'crop_fill':
                filter_str = (
                    f"{pre_chain}scale={width}:{height}:force_original_aspect_ratio=increase,"
                    f"crop={width}:{height},"
                    f"fps={fps},setsar=1,format=yuv420p{tpad_str}{fade_suffix}[v{i}]"
                )
            elif aspect_ratio == '9:16' and framing_mode == 'blur_pillarbox':
                filter_parts.append(f"{pre_chain}split=2[vbg_in_{i}][vfg_in_{i}]")
                filter_parts.append(
                    f"[vbg_in_{i}]scale={width}:{height}:force_original_aspect_ratio=increase,"
                    f"crop={width}:{height},boxblur=24:4,eq=brightness=-0.12[vbg_{i}]"
                )
                filter_parts.append(
                    f"[vfg_in_{i}]scale={width}:{height}:force_original_aspect_ratio=decrease[vfg_{i}]"
                )
                filter_str = (
                    f"[vbg_{i}][vfg_{i}]overlay=(W-w)/2:(H-h)/2,"
                    f"fps={fps},setsar=1,format=yuv420p{tpad_str}{fade_suffix}[v{i}]"
                )
            elif aspect_ratio == '9:16' and framing_mode == 'split_screen':
                top_h = (height // 2) - ((height // 2) % 2)
                bot_h = height - top_h
                filter_parts.append(f"{pre_chain}split=2[vtop_in_{i}][vbot_in_{i}]")
                filter_parts.append(
                    f"[vtop_in_{i}]scale={width}:{top_h}:force_original_aspect_ratio=decrease,"
                    f"pad={width}:{top_h}:(ow-iw)/2:(oh-ih)/2:black[vtop_{i}]"
                )
                filter_parts.append(
                    f"[vbot_in_{i}]scale={width}:{bot_h}:force_original_aspect_ratio=increase,"
                    f"crop={width}:{bot_h}[vbot_{i}]"
                )
                filter_str = (
                    f"[vtop_{i}][vbot_{i}]vstack=inputs=2,"
                    f"fps={fps},setsar=1,format=yuv420p{tpad_str}{fade_suffix}[v{i}]"
                )
            elif aspect_ratio == '9:16' and framing_mode == 'split_lr_stack':
                # Phase 2C: 50/50 side-by-side split clip (StreamYard/Riverside) -> Left on Top, Right on Bottom
                top_h = (height // 2) - ((height // 2) % 2)
                bot_h = height - top_h
                filter_parts.append(f"{pre_chain}split=2[vleft_in_{i}][vright_in_{i}]")
                filter_parts.append(
                    f"[vleft_in_{i}]crop=iw/2:ih:0:0,"
                    f"scale={width}:{top_h}:force_original_aspect_ratio=increase,"
                    f"crop={width}:{top_h}[vtop_{i}]"
                )
                filter_parts.append(
                    f"[vright_in_{i}]crop=iw/2:ih:iw/2:0,"
                    f"scale={width}:{bot_h}:force_original_aspect_ratio=increase,"
                    f"crop={width}:{bot_h}[vbot_{i}]"
                )
                filter_str = (
                    f"[vtop_{i}][vbot_{i}]vstack=inputs=2,"
                    f"fps={fps},setsar=1,format=yuv420p{tpad_str}{fade_suffix}[v{i}]"
                )
            elif aspect_ratio == '9:16' and framing_mode in (
                'pip_br_stack',
                'pip_bl_stack',
                'pip_tr_stack',
                'pip_tl_stack',
            ):
                # Phase 2C: Screen share + corner PiP host clip (OBS/Loom) -> Wide Screen Top + Corner PiP Host Bottom
                top_h = (height // 2) - ((height // 2) % 2)
                bot_h = height - top_h
                if framing_mode == 'pip_bl_stack':
                    pip_crop = "crop=iw*0.34:ih*0.36:0:ih*0.64"
                elif framing_mode == 'pip_tr_stack':
                    pip_crop = "crop=iw*0.34:ih*0.36:iw*0.66:0"
                elif framing_mode == 'pip_tl_stack':
                    pip_crop = "crop=iw*0.34:ih*0.36:0:0"
                else:
                    pip_crop = "crop=iw*0.34:ih*0.36:iw*0.66:ih*0.64"
                filter_parts.append(f"{pre_chain}split=2[vscreen_in_{i}][vpip_in_{i}]")
                filter_parts.append(
                    f"[vscreen_in_{i}]scale={width}:{top_h}:force_original_aspect_ratio=decrease,"
                    f"pad={width}:{top_h}:(ow-iw)/2:(oh-ih)/2:black[vtop_{i}]"
                )
                filter_parts.append(
                    f"[vpip_in_{i}]{pip_crop},"
                    f"scale={width}:{bot_h}:force_original_aspect_ratio=increase,"
                    f"crop={width}:{bot_h}[vbot_{i}]"
                )
                filter_str = (
                    f"[vtop_{i}][vbot_{i}]vstack=inputs=2,"
                    f"fps={fps},setsar=1,format=yuv420p{tpad_str}{fade_suffix}[v{i}]"
                )
            else:
                # Scale to target resolution and set framerate
                # setpts=PTS-STARTPTS resets video timestamps to start at 0 for proper concatenation sync
                filter_str = (
                    f"{pre_chain}scale={width}:{height}:force_original_aspect_ratio=decrease,"
                    f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:black,"
                    f"fps={fps},setsar=1{tpad_str}{fade_suffix}[v{i}]"
                )
        filter_parts.append(filter_str)
        video_concat_inputs.append(f"[v{i}]")
        
        # Check per-segment audio source and volume
        audio_source = segment.get('audioSource', 'original')
        raw_seg_volume = segment.get('audioVolume')
        seg_audio_volume = (
            float(raw_seg_volume) * float(segment_audio_volume)
            if raw_seg_volume is not None
            else float(segment_audio_volume)
        )
        duration = segment.get('duration', 5)
        seg_out_dur = _segment_output_duration(segment)
        
        # Debug: Log per-segment audio settings
        print(
            f"[FFmpeg] Segment {i}: assetType={'image' if is_still else 'video'}, audioSource='{audio_source}', "
            f"volume={seg_audio_volume}, duration={duration}, preHold={pre_hold}, pauseDuration={pause_duration}"
        )
        
        if not has_embed_audio:
            continue

        seg_probe = probes[i] if probes and i < len(probes) else None
        has_input_audio = True if seg_probe is None else bool(seg_probe.get('audio_codec'))

        if not is_still and audio_source == 'original' and has_input_audio:
            # Use original MP4 audio - normalize format for concat compatibility
            print(f"[FFmpeg] Segment {i}: Using ORIGINAL audio from MP4")
            trim_in = float(segment.get('videoTrimInSec') or 0)
            raw_trim_out = segment.get('videoTrimOutSec')
            atrim_clause = ""
            if trim_in > 0.001 or raw_trim_out is not None:
                end_clause = f":end={float(raw_trim_out)}" if raw_trim_out is not None else ""
                atrim_clause = f"atrim=start={trim_in}{end_clause},"
            atempo_chain = build_atempo_filter_chain(playback_rate)
            atempo = f"{atempo_chain}," if atempo_chain else ""
            audio_filter = (
                f"[{i}:a]{atrim_clause}asetpts=PTS-STARTPTS,{atempo}"
                f"aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo{adelay_str}{apad_str}"
            )
            if seg_audio_volume != 1.0:
                audio_filter += f",volume={seg_audio_volume}"
            audio_filter += f"[seg_audio_{i}]"
            filter_parts.append(audio_filter)
            segment_audio_streams.append((f"[seg_audio_{i}]", seg_out_dur))
        elif audio_source == 'voiceover' and i in voiceover_input_map:
            # Use voiceover audio (with optional time slicing)
            voiceover_input_idx = voiceover_input_map[i]
            voiceover_start = segment.get('voiceoverStartTime', 0)
            voiceover_duration = segment.get('voiceoverDuration', duration)
            
            # Build filter: extract time slice, apply volume, and normalize format for concat compatibility
            vo_filter = (
                f"[{voiceover_input_idx}:a]atrim=start={voiceover_start}:duration={voiceover_duration},"
                f"asetpts=PTS-STARTPTS,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo{adelay_str}{apad_str}"
            )
            if seg_audio_volume != 1.0:
                vo_filter += f",volume={seg_audio_volume}"
            vo_filter += f"[vo_audio_{i}]"
            filter_parts.append(vo_filter)
            segment_audio_streams.append((f"[vo_audio_{i}]", seg_out_dur))
        else:
            # Muted or still-image segment — synthetic silence for timeline alignment
            silent_dur = max(0.05, seg_out_dur)
            print(f"[FFmpeg] Segment {i}: Synthetic silence ({silent_dur}s)")
            audio_filter = (
                f"anullsrc=channel_layout=stereo:sample_rate=48000,"
                f"atrim=duration={silent_dur:.3f},asetpts=PTS-STARTPTS[seg_audio_{i}]"
            )
            filter_parts.append(audio_filter)
            segment_audio_streams.append((f"[seg_audio_{i}]", silent_dur))
    
    # Concatenate all video segments (video only). A dissolve blends inside
    # the outgoing shot and still concatenates the full incoming shot.
    video_concat_inputs = apply_same_length_dissolves(filter_parts, video_segments)
    if len(video_concat_inputs) > 1:
        concat_filter = f"{''.join(video_concat_inputs)}concat=n={len(video_segments)}:v=1:a=0[outv]"
        filter_parts.append(concat_filter)
        video_output = "[outv]"
    else:
        video_output = "[v0]"
    
    # Apply text overlays to the video stream
    if text_overlays and len(text_overlays) > 0:
        print(f"[FFmpeg] Adding {len(text_overlays)} text overlay(s)")
        text_filters = build_text_overlay_filters(
            text_overlays=text_overlays,
            input_label=video_output,
            output_label="[textv]",
            width=width,
            height=height,
        )
        if text_filters:
            filter_parts.extend(text_filters)
            video_output = "[textv]"
    
    # Apply watermark to the video stream (after text overlays)
    if watermark and watermark.get('type'):
        wm_type = watermark.get('type')
        if wm_type == 'image' and wm_input_idx is not None:
            ist = watermark.get('imageStyle') or {}
            wm_w = max(8, int((ist.get('width', 10) / 100.0) * width))
            opacity = float(ist.get('opacity', 0.7))
            pad = int(watermark.get('padding', 60))
            anchor = str(watermark.get('anchor', 'bottom-right'))
            print(f"[FFmpeg] Adding image watermark: anchor={anchor}, widthPx={wm_w}, opacity={opacity}")
            img_filters = build_image_watermark_filters(
                wm_input_idx=wm_input_idx,
                input_label=video_output,
                output_label="[wmv]",
                anchor=anchor,
                padding=pad,
                wm_width_px=wm_w,
                opacity=opacity,
            )
            filter_parts.extend(img_filters)
            video_output = "[wmv]"
        elif wm_type == 'text':
            tprev = str((watermark.get('text') or ''))[:30]
            print(f"[FFmpeg] Adding text watermark: text={tprev!r}...")
            wm_filter = build_watermark_text_filter(
                watermark=watermark,
                input_label=video_output,
                output_label="[wmv]",
                width=width,
                height=height,
            )
            if wm_filter:
                filter_parts.append(wm_filter)
                video_output = "[wmv]"
        else:
            print(f"[FFmpeg] Skipping watermark: type={wm_type!r}, imageInputOk={wm_input_idx is not None}")
    
    # Initialize audio tracking
    src_audio_output = None
    all_audio_inputs = []
    
    # Concatenate all segment audio streams (each stream can be original, voiceover, or silence)
    if len(segment_audio_streams) > 0:
        if len(segment_audio_streams) > 1:
            audio_stream_refs = ''.join([s[0] for s in segment_audio_streams])
            src_audio_concat = f"{audio_stream_refs}concat=n={len(segment_audio_streams)}:v=0:a=1[src_audio]"
            filter_parts.append(src_audio_concat)
            src_audio_output = "[src_audio]"
        else:
            src_audio_output = segment_audio_streams[0][0]
        all_audio_inputs.append(src_audio_output)
    
    # Audio mixing: combine source audio with overlay audio clips
    speech_overlay_labels = []
    music_overlay_labels = []
    other_overlay_labels = []
    if audio_clips:
        for i, clip in enumerate(audio_clips):
            input_idx = audio_inputs_start + i
            delay_ms = int(clip.get('startTime', 0) * 1000)
            volume = clip.get('volume', 1.0)
            pr = clip.get('playbackRate', 1.0) or 1.0
            tempo = build_atempo_filter_chain(float(pr))
            chain = (
                audio_source_window_filters(clip)
                + explicit_audio_duration_filters(clip)
                + audio_fade_filters(clip)
            )
            chain.append(f"adelay={delay_ms}|{delay_ms}")
            if tempo:
                chain.append(tempo)
            chain.extend(narration_bass_filters(clip))
            chain.append(f"volume={volume}")
            chain.append("aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo")
            lbl = f"[overlay_a{i}]"
            audio_filter = f"[{input_idx}:a]{','.join(chain)}{lbl}"
            filter_parts.append(audio_filter)
            all_audio_inputs.append(lbl)
            clip_type = str(clip.get('type') or '').lower()
            if clip_type in ('dialogue', 'narration'):
                speech_overlay_labels.append(lbl)
            elif clip_type == 'music':
                music_overlay_labels.append(lbl)
            else:
                other_overlay_labels.append(lbl)

    # Real-time broadcast sidechain music ducking under voice/speech bus
    speech_bus_inputs = ([src_audio_output] if src_audio_output else []) + speech_overlay_labels
    if sidechain_duck_music and speech_bus_inputs and music_overlay_labels:
        if len(speech_bus_inputs) > 1:
            filter_parts.append(
                f"{''.join(speech_bus_inputs)}amix=inputs={len(speech_bus_inputs)}:duration=longest:normalize=0[speech_bus_raw]"
            )
            speech_bus = "[speech_bus_raw]"
        else:
            speech_bus = speech_bus_inputs[0]
        filter_parts.append(f"{speech_bus}asplit=2[speech_mix][speech_sc]")

        if len(music_overlay_labels) > 1:
            filter_parts.append(
                f"{''.join(music_overlay_labels)}amix=inputs={len(music_overlay_labels)}:duration=longest:normalize=0[music_bus_raw]"
            )
            music_bus = "[music_bus_raw]"
        else:
            music_bus = music_overlay_labels[0]

        filter_parts.append(
            f"{music_bus}[speech_sc]sidechaincompress=threshold=0.03:ratio=4.0:attack=40:release=350:makeup=1[music_ducked]"
        )
        final_mix_inputs = ["[speech_mix]", "[music_ducked]"] + other_overlay_labels
        filter_parts.append(
            f"{''.join(final_mix_inputs)}amix=inputs={len(final_mix_inputs)}:duration=longest:normalize=0[outa]"
        )
        audio_output = "[outa]"
    elif len(all_audio_inputs) > 1:
        mix_filter = f"{''.join(all_audio_inputs)}amix=inputs={len(all_audio_inputs)}:duration=longest:normalize=0[outa]"
        filter_parts.append(mix_filter)
        audio_output = "[outa]"
    elif len(all_audio_inputs) == 1:
        # Only one audio source (either segment audio or single overlay)
        audio_output = all_audio_inputs[0]
    else:
        # No audio at all
        audio_output = None

    video_duration = sum(_segment_output_duration(segment) for segment in video_segments)
    video_output, intro_filters = apply_scene_intro_transition(
        video_output,
        scene_intro_transition,
        video_duration,
    )
    filter_parts.extend(intro_filters)
    video_output, end_filters = apply_scene_end_transition(
        video_output,
        scene_end_transition,
        video_duration,
        width,
        height,
        fps,
        next_frame_idx,
    )
    filter_parts.extend(end_filters)
    try:
        hold = float((scene_end_transition or {}).get('holdSec') or 0)
    except (TypeError, ValueError):
        hold = 0.0
    if hold >= 0.05 and audio_output and end_filters:
        filter_parts.append(f"{audio_output}apad=pad_dur={hold:.3f}[sceneholda]")
        audio_output = "[sceneholda]"

    loudnorm_str = resolve_loudnorm_filter(loudness_target)
    if audio_output and loudnorm_str:
        filter_parts.append(f"{audio_output}{loudnorm_str}[loudnorma]")
        audio_output = "[loudnorma]"
    
    # Add filter complex to command
    if filter_parts:
        cmd.extend(['-filter_complex', ';'.join(filter_parts)])
    
    # Map outputs
    cmd.extend(['-map', video_output])
    if audio_output:
        cmd.extend(['-map', audio_output])
    
    # Output settings (uses NVIDIA L4 h264_nvenc when available, automatic libx264 fallback)
    cmd.extend(build_video_encode_args(encode_quality=encode_quality))
    
    if audio_output:
        cmd.extend([
            '-c:a', 'aac',
            '-b:a', '192k',
        ])
    
    # Note: Removed forced -t duration flag to let FFmpeg determine output length
    # from actual concatenated video/audio streams (metadata duration may not match actual file duration)
    
    # Output file
    cmd.append(output_path)
    
    return cmd
