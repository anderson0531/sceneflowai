import type { LongformChapterAnatomyLocaleCopy } from '../longformChapterAnatomyTypes'

export const CHAPTER_ANATOMY_JA: LongformChapterAnatomyLocaleCopy = {
  eyebrow: 'インタラクティブ長編ブループリント · 1時間超の長編映画 または 全6話シリーズ',
  heading: '1時間超の人生の物語と時代再現映像がどのように生まれるかを見る',
  subtitle:
    '短い予告編だけでは、その深みは伝えきれません。全6章・68分の完全な長編構成——1本の1時間超4K長編映画としても、一気見できる全6話シリーズとしても納品可能——を紐解き、映像の残っていない時代を SceneFlow がいかにして当時の人物・場所・文化・歴史的背景まで忠実に再現し、観る人に追体験させるかをご覧ください。',
  modeLabel: '納品フォーマット：',
  modeFeatureLabel: '1時間超・長編映画',
  modeFeatureMeta: '68分連続本編 · 全6章 · 360以上の演出済み4Kカット',
  modeSeriesLabel: 'マルチエピソード・シリーズ',
  modeSeriesMeta: '一気見できる全6話（各10〜12分） · 共有コンティニュイティ・ボールト',
  totalRuntimeBadge: '総尺 68分',
  totalFramesBadge: '360以上の演出済み4Kカット',
  inputBoxHeading: 'ご用意いただく素材',
  recreatedBoxHeading: 'SceneFlow が視聴者のために再現する世界',
  labelPeople: '年齢ロックされた人物表現',
  labelLocation: '時代考証に基づくロケーションと美術',
  labelCulture: '文化と歴史的コンテキスト',
  labelAudioProps: '家宝・声・劇伴スコア',
  livingVaultNote:
    'リビング・コンティニュイティ・ボールト：コンティニュイティ・ライブラリコードを使えば、来年以降いつでも第7話や新たな家族の章を追加制作できます。顔立ち・声・大切な思い出の品は永続的にロックされます。',
  sampleChapterReadyBadge: '注目再現チャプター',
  sampleChapterNote:
    '3〜5分の本編抜粋チャプター枠——わずか5秒のAIクリップを遥かに超え、複数シーンにわたる人物・空間・文化の一貫性を実証するために設計されています。',
  watchChapterCta: '注目チャプターをプレビュー',
  chapters: [
    {
      id: 'ch1_roots',
      chapterNumber: 1,
      featureLabel: '第1章',
      seriesLabel: '第1話',
      timecodeRange: '00:00 – 10:30',
      durationLabel: '10.5分',
      eraBadge: '1958年 · 幼少期のルーツ',
      title: '石畳の通りとラジオの夜',
      posterImage: '/images/landing/longform/life-ch1-1958-childhood.jpg',
      clientInputLabel: '色あせた白黒写真2枚＋3分の音声メモ',
      clientInputDetail:
        '折り目のついた幼少期のスナップ写真2枚と、日曜日の家族の食卓や祖母の台所について語った短いスマートフォン録音のみ。',
      reenactmentPeople:
        '現在の肖像写真から骨格構造を厳密にロックし、14歳のエレナと若き日の両親を再現。',
      reenactmentLocation:
        '1958年の戦後地中海沿いの街並み、石造りの中庭、陽光の差し込む台所のコンロ。',
      reenactmentCulture:
        '1950年代後半のラジオ放送、戦後の地域経済、当時の装い、日曜朝の市場の賑わいまで忠実に描写。',
      reenactmentAudioProps:
        '温かみのあるクローン・ナレーション音声、イタリアン・フォークギターの劇伴、調理の環境音、真鍮の留め金がついたレシピ帳を完全固定。',
      narrativeSummary:
        '1958年の息づく五感の世界から物語を幕開けさせ、若い世代が単なる年号ではなく、その後のすべてを形づくった街並み・音楽・家族の温もりを肌で感じられるようにします。',
    },
    {
      id: 'ch2_crossing',
      chapterNumber: 2,
      featureLabel: '第2章',
      seriesLabel: '第2話',
      timecodeRange: '10:30 – 22:30',
      durationLabel: '12.0分',
      eraBadge: '1966年 · 大海原を越えて',
      title: '雨のナポリ埠頭と新たな地平線',
      posterImage: '/images/trailers/video-memoir-poster.webp',
      featuredChapterBadge: '代表作・時代再現チャプター',
      clientInputLabel: 'パスポート写真1枚＋4分の語り',
      clientInputDetail:
        '1966年の出航時の映像は一切残っていません。手元にあるのはパスポート写真1枚と、船上でマテオと出会ったエレナの記憶だけ。',
      reenactmentPeople:
        '22歳のエレナと24歳のマテオを65以上の連続カットにわたって顔立ち・衣装のブレ一切なしで固定。',
      reenactmentLocation:
        '雨に濡れた1966年の港のタラップ、タングステン灯が揺れる客船の甲板、到着地の税関ホール。',
      reenactmentCulture:
        '1960年代半ばの船旅の作法、当時のウールコート、大西洋横断移民の歴史的節目、時代の新聞見出し。',
      reenactmentAudioProps:
        '二人の視点で紡ぐクローン対話音声、霧笛と雨音のアンビエント、セリフに合わせて抑揚するオーケストラ弦楽、1966年当時の革表紙ノート。',
      narrativeSummary:
        '映像に残らなかった人生最大の転機をスクリーンへ蘇らせ、SceneFlow が12分間のチャプター全体を通して繊細な感情演技と時代考証を維持できることを証明します。',
    },
    {
      id: 'ch3_storefront',
      chapterNumber: 3,
      featureLabel: '第3章',
      seriesLabel: '第3話',
      timecodeRange: '22:30 – 34:00',
      durationLabel: '11.5分',
      eraBadge: '1974年 · ゼロからの創業',
      title: '角のレンガ窯で迎えた最初の冬',
      posterImage: '/images/landing/longform/life-ch3-1974-bakery.jpg',
      clientInputLabel: 'ヴィンテージのポラロイド写真3枚＋店舗住所',
      clientInputDetail:
        '創業当時のベーカリーの看板が写った黄ばんだポラロイド3枚と、1974年の不況下に毎朝4時起きで働いた思い出話。',
      reenactmentPeople:
        '30歳のエレナと32歳のマテオを、時代に合った髪型・小麦粉のついたエプロン・変わらぬ家族の面影で描写。',
      reenactmentLocation:
        '1974年の雪に覆われた街角の店舗、手描きのウィンドウ看板、赤々と燃える中古のレンガ窯。',
      reenactmentCulture:
        '1970年代の地域商店街の経済事情、路肩に並ぶ当時の車、地元ラジオのヒット曲、労働者階級の不屈の精神。',
      reenactmentAudioProps:
        '薪がはぜる窯のフォーリー音、朝のドアベル、通りの名や家族の姓まで自然な発音で統一ロック。',
      narrativeSummary:
        '1970年代のリアルな経済・文化背景を家族の起業の奮闘に織り込み、身内の逸話を時代を映す本格的なドキュメンタリーへと昇華させます。',
    },
    {
      id: 'ch4_rally',
      chapterNumber: 4,
      featureLabel: '第4章',
      seriesLabel: '第4話',
      timecodeRange: '34:00 – 45:30',
      durationLabel: '11.5分',
      eraBadge: '1978年 · 写真の残らない危機',
      title: '街のみんながベーカリーを救った夜',
      posterImage: '/images/landing/longform/life-ch4-1978-storm-rally.jpg',
      clientInputLabel: '写真0枚 · 家族に語り継がれる話のみ',
      clientInputDetail:
        '1978年の冬の暴風雨による浸水の夜、カメラを構える余裕など誰にもありませんでした。それでも家族の歴史の中で最も語り継がれる一夜です。',
      reenactmentPeople:
        '一貫性をロックしたエレナ、マテオ、幼い子どもたち、そして馴染みの近隣住民たちを躍動感ある動きで演出。',
      reenactmentLocation:
        '1974年から固定された同じベーカリーの店内が、嵐の雨、ランタンの光、近隣住民のバケツリレーによって一変する様子を再現。',
      reenactmentCulture:
        '1970年代後半の地域コミュニティの連帯、当時の防寒具、地域のニュース速報の緊迫感をドラマに融合。',
      reenactmentAudioProps:
        '迫力の暴風雨SFXステム、鼓動のようなパーカッション劇伴、そして1966年の革製レシピトランクを救い出す象徴的な場面。',
      narrativeSummary:
        'SceneFlow の「コンティニュイティ固定アクティブ演出」の真価を発揮。アーカイブ写真が1枚もなくても、見慣れた顔と空間をそのままに物語最大のクライマックスを体感できます。',
    },
    {
      id: 'ch5_generations',
      chapterNumber: 5,
      featureLabel: '第5章',
      seriesLabel: '第5話',
      timecodeRange: '45:30 – 56:30',
      durationLabel: '11.0分',
      eraBadge: '1994〜2012年 · 受け継がれる灯',
      title: '卒業式、結婚式、そして日曜の食卓',
      posterImage: '/images/landing/longform/life-ch5-family-table.jpg',
      clientInputLabel: '家族アルバム写真15枚＋親族からの音声メッセージ',
      clientInputDetail:
        '1990〜2000年代の節目のスキャン写真に、ゲスト投稿リンク経由で子どもたちや姪たちから集めた音声トリビュートを組み合わせ。',
      reenactmentPeople:
        '52歳から68歳への自然な年齢変化に加え、三世代にわたる親族の面影を高精度に一致。',
      reenactmentLocation:
        '広がった家族のダイニング、大学の卒業式の芝生、実際の自宅に寄り添う陽当たりのよい夏のポーチ。',
      reenactmentCulture:
        '各年代ならではのファッション、室内の設え、移民のルーツと現代の家族生活をつなぐ祝祭の風景。',
      reenactmentAudioProps:
        'マルチパースペクティブ音声トラック：英語・イタリア語・日本語・スペイン語で視聴でき、どの世代も言葉の壁なく楽しめます。',
      narrativeSummary:
        '大切な実物写真と演出によるつなぎのシーンをシームレスに融合し、30年にわたる家族の節目を単なるスライドショーではなく一本の映画として紡ぎます。',
    },
    {
      id: 'ch6_legacy',
      chapterNumber: 6,
      featureLabel: '第6章',
      seriesLabel: '第6話',
      timecodeRange: '56:30 – 68:00',
      durationLabel: '11.5分',
      eraBadge: '現在 · 生き続けるレガシー',
      title: '80歳の再会と次世代へ手渡すレシピ',
      posterImage: '/images/landing/longform/life-ch6-80th-reunion.jpg',
      clientInputLabel: 'リビングのスマホ動画1本＋最近の家族写真',
      clientInputDetail:
        '82歳のエレナが孫娘マヤへレシピ帳を手渡す、温かな5分間のリビング録画。',
      reenactmentPeople:
        '実在の82歳のエレナを、14歳・22歳・52歳当時の印象的な回想カットと自然に接続。',
      reenactmentLocation:
        '第1章の1958年の台所の温かな構図と呼応する、陽光の満ちた現代の家族のダイニングテーブル。',
      reenactmentCulture:
        '文化的ルーツ、言葉の継承、そして家族の絆を讃える現代の多世代の祝宴。',
      reenactmentAudioProps:
        '完全4Kマスター（-14 LUFS放送基準ミックス）、QRコード連動の記念ハードカバー本、将来の続編に備えたリビング・コンティニュイティ・ボールト。',
      narrativeSummary:
        '68分の長編映画（あるいはシーズン1最終話）を深い感動の余韻で締めくくり、劇場品質の家宝となる本編とすぐ共有できる2分間の予告編を家族へ届けます。',
    },
  ],
  mathHeading: '短尺AI動画ツールでは1時間超の長編作品を成立させられない理由',
  mathSubtitle:
    '見栄えのする5秒クリップを1本作るのは簡単です。しかし、60年にわたる360以上の一貫したカット、継続登場するキャスト、時代考証、放送品質の音響を保ち続けることは、あらゆるプロンプト型クリップ生成ツールの限界を超えています。',
  mathShortformLabel: '短尺AIクリップアプリ',
  mathSceneFlowLabel: 'SceneFlow 長編スタジオ',
  mathStats: [
    {
      metric: '360以上のカット',
      label: '1時間作品あたり',
      shortformReality: '1,500回以上の手動プロンプト再生成。5秒ごとに顔・衣装・部屋が別人や別空間へ崩れる。',
      sceneFlowReality: 'コンティニュイティ・ボールトが全章・全話を通じて人物・年齢変化・場所・小道具を一貫ロック。',
    },
    {
      metric: '80〜120時間 → 2〜4時間',
      label: '制作の経済性',
      shortformReality: '何週間もの脆い手動つなぎ合わせ、外部DAWでの整音、採算の合わないGPUコスト。',
      sceneFlowReality: 'ブループリント → 観客共鳴度検証 → 並列エージェント → 放送基準ミキサーを単一パイプラインで統合。',
    },
    {
      metric: '長編映画 または シリーズ',
      label: '数十年を描く物語構造',
      shortformReality: '物語構造も歴史・文化の文脈もなく、30秒を超えると単調で破綻する構成。',
      sceneFlowReality: '90%以上の共鳴スコアを誇る多幕構成脚本に時代・地域の文脈を織り込み、長編1本または全6話以上で納品。',
    },
  ],
}
