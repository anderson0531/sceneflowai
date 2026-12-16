import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap rounded-lg text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        // Back-compat: default maps to secondary slate surface
        default: "bg-slate-800 text-slate-100 border border-slate-700 hover:bg-slate-700 hover:text-white",
        // Primary creation / progression CTA (unified cyan -> indigo brand gradient)
        primary: "bg-gradient-to-r from-cyan-500 to-indigo-600 text-white font-semibold shadow-lg shadow-cyan-950/30 hover:from-cyan-400 hover:to-indigo-500",
        // Interactive Director action (Series / Blueprint / Scene / Shot / Voice / Score / Reference Director)
        director: "border border-cyan-500/40 bg-cyan-500/10 text-cyan-200 hover:bg-cyan-500/20 hover:border-cyan-400/60 hover:text-cyan-100",
        // Autonomous Batch Agent action (Production / Scene / Audio / Stills / Clips / Continuity / Languages Agent)
        agent: "border border-indigo-500/40 bg-indigo-500/15 text-indigo-200 hover:bg-indigo-500/25 hover:border-indigo-400/60 hover:text-white",
        // Ready / proceed handoff action (Go to Production Stage, Confirm & Lock)
        ready: "bg-emerald-600 text-white font-semibold hover:bg-emerald-500 shadow-sm",
        destructive: "bg-red-600 text-white hover:bg-red-500",
        secondary: "bg-slate-800 text-slate-100 border border-slate-700 hover:bg-slate-700 hover:text-white",
        outline: "border border-slate-700 bg-transparent text-slate-200 hover:bg-slate-800/80 hover:text-white",
        ghost: "bg-transparent text-slate-400 hover:text-slate-100 hover:bg-slate-800/60",
        link: "text-cyan-400 underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2 text-sm",
        sm: "h-8 rounded-md px-3 text-xs",
        lg: "h-11 rounded-lg px-6 text-sm",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "secondary",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => {
    return (
      <button
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
