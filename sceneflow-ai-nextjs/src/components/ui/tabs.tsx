"use client"

import * as React from "react"
import * as TabsPrimitive from "@radix-ui/react-tabs"

import { cn } from "@/lib/utils"

export type TabsAccent = "default" | "series" | "blueprint" | "production" | "emerald"

const TabsAccentContext = React.createContext<TabsAccent>("default")

const ACTIVE_UNDERLINE_CLASS: Record<TabsAccent, string> = {
  default: "group-data-[state=active]:bg-cyan-400",
  series: "group-data-[state=active]:bg-amber-400",
  blueprint: "group-data-[state=active]:bg-cyan-400",
  production: "group-data-[state=active]:bg-indigo-400",
  emerald: "group-data-[state=active]:bg-emerald-400",
}

const ACTIVE_TEXT_CLASS: Record<TabsAccent, string> = {
  default: "data-[state=active]:text-white",
  series: "data-[state=active]:text-amber-300",
  blueprint: "data-[state=active]:text-cyan-200",
  production: "data-[state=active]:text-indigo-200",
  emerald: "data-[state=active]:text-emerald-200",
}

interface TabsProps extends React.ComponentPropsWithoutRef<typeof TabsPrimitive.Root> {
  accent?: TabsAccent
}

const Tabs = ({ accent = "default", ...props }: TabsProps) => (
  <TabsAccentContext.Provider value={accent}>
    <TabsPrimitive.Root {...props} />
  </TabsAccentContext.Provider>
)

const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      // container
      "inline-flex max-w-full items-center justify-start overflow-x-auto rounded-lg bg-slate-900/70 p-1 text-slate-400 border border-slate-800",
      // spacing
      "h-10 gap-1",
      className
    )}
    {...props}
  />
))
TabsList.displayName = TabsPrimitive.List.displayName

interface TabsTriggerProps
  extends React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger> {
  accent?: TabsAccent
}

const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  TabsTriggerProps
>(({ className, accent, children, ...props }, ref) => {
  const inheritedAccent = React.useContext(TabsAccentContext)
  const resolvedAccent = accent ?? inheritedAccent

  return (
    <TabsPrimitive.Trigger
      ref={ref}
      className={cn(
        // base
        "relative inline-flex items-center justify-center whitespace-nowrap rounded-md px-3 py-1.5 text-sm font-medium shrink-0",
        "transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950",
        "disabled:pointer-events-none disabled:opacity-50",
        // colors
        "group text-slate-400 hover:text-slate-200",
        ACTIVE_TEXT_CLASS[resolvedAccent],
        // active bg
        "data-[state=active]:bg-slate-800/90",
        // size & hit area
        "min-w-[56px]",
        className
      )}
      {...props}
    >
      <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-2 -bottom-0.5 h-0.5 rounded-full bg-transparent transition-colors",
          ACTIVE_UNDERLINE_CLASS[resolvedAccent]
        )}
      />
    </TabsPrimitive.Trigger>
  )
})
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName

const TabsContent = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      "mt-2 ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 focus-visible:ring-offset-2",
      className
    )}
    {...props}
  />
))
TabsContent.displayName = TabsPrimitive.Content.displayName

export { Tabs, TabsList, TabsTrigger, TabsContent }
