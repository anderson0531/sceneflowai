import { redirect } from 'next/navigation'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { isAdminEmail } from '@/lib/adminUtils'
import { CreditGrantCard } from '@/components/admin/CreditGrantCard'
import { CreditRecalculateCard } from '@/components/admin/CreditRecalculateCard'
import { FinanceReportCard } from '@/components/admin/FinanceReportCard'
import { LaunchEmailCard } from '@/components/admin/LaunchEmailCard'
import { OriginalsSeedCard } from '@/components/admin/OriginalsSeedCard'
import { ModelIntelligenceAdvisorCard } from '@/components/admin/ModelIntelligenceAdvisorCard'
import { ModelVersionsCard } from '@/components/admin/ModelVersionsCard'
import { PricingRateCard } from '@/components/admin/PricingRateCard'
import { SocialPublishingOAuthCard } from '@/components/admin/SocialPublishingOAuthCard'
import { OpsMonitorCard } from '@/components/admin/OpsMonitorCard'
import { SupportEscalationsCard } from '@/components/admin/SupportEscalationsCard'

export const dynamic = 'force-dynamic'

export default async function AdminPage() {
  // Server-side admin check
  const session = await getServerSession(authOptions)
  
  if (!session?.user?.email || !isAdminEmail(session.user.email)) {
    redirect('/dashboard/settings')
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h2 className="text-2xl font-semibold text-white mb-2">Admin Panel</h2>
        <p className="text-gray-400">
          Manage system functions, user credits, and administrative controls.
        </p>
      </div>

      {/* Admin Function Cards */}
      <div className="grid grid-cols-1 gap-6">
        <ModelIntelligenceAdvisorCard />
        <ModelVersionsCard />
        <SocialPublishingOAuthCard />
        <OpsMonitorCard />
        <SupportEscalationsCard />
        <PricingRateCard />
        <FinanceReportCard />
        <CreditGrantCard />
        <CreditRecalculateCard />
        <LaunchEmailCard />
        <OriginalsSeedCard />
      </div>
    </div>
  )
}

