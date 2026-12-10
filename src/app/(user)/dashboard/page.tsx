"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useAuthStore } from "@/store/auth.store";
import { toast } from "@/lib/toast";
import { useIsMobile } from "@/hooks/use-is-mobile";
import { DashboardMobileView } from "@/components/dashboard/dashboard-mobile-view";
import {
  subscriptionService,
  type SubscriptionResItem,
} from "@/services/api/subscription.service";
import { invoiceService, type InvoiceItem } from "@/services/api/invoice.service";
import { locationService, type LocationItem } from "@/services/api/location.service";
import { packageService, type PublicPackage } from "@/services/api/package.service";
import { walletService } from "@/services/api/wallet.service";
import { ActivePlanCard } from "@/components/dashboard/active-plan-card";
import { KpiMetricCards } from "@/components/dashboard/kpi-metric-cards";
import { QuickActionsHub } from "@/components/dashboard/quick-actions-hub";
import {
  AlertTriangle,
  AlertCircle,
  Compass,
  ChevronLeft,
  Calendar as CalendarIcon,
} from "lucide-react";
import { SubscriptionCalendarView } from "@/components/dashboard/subscription-calendar-modal";
import { SubscriptionCalendar } from "@/components/dashboard/subscription-calendar";
import { userService, type BillingProfileRes } from "@/services/api/user.service";
import { calculateProfileCompletion } from "@/utils/profile-completion";

export default function CustomerDashboardPage() {
  const { user } = useAuthStore();
  const isMobile = useIsMobile();

  const [subscriptions, setSubscriptions] = useState<SubscriptionResItem[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [locations, setLocations] = useState<LocationItem[]>([]);
  const [packages, setPackages] = useState<PublicPackage[]>([]);
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [billingProfile, setBillingProfile] = useState<BillingProfileRes | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  // Modal for cancelling subscription
  const [cancelModalSubId, setCancelModalSubId] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  // Tab mode for active subscription view: plan summary card vs full delivery calendar
  const [viewTab, setViewTab] = useState<"card" | "calendar">("card");

  const fetchDashboardData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [allSubs, locsData, pkgsData, balanceData, profileData] = await Promise.all([
        subscriptionService.getSubscriptions(),
        locationService.getLocations().catch(() => []),
        packageService.getPublicPackages().catch(() => []),
        walletService.getBalance().catch(() => 0),
        userService.getBillingProfile().catch(() => null),
      ]);

      // Only filter active subscriptions
      const activeSubs = (allSubs || []).filter(
        (s) => s.status?.toUpperCase() === "ACTIVE"
      );

      // Fetch invoices only for active subscriptions
      const activeInvoices = await invoiceService.getActiveSubscriptionsInvoices(activeSubs, {
        maxSubscriptions: 2,
      });

      setSubscriptions(activeSubs);
      setInvoices(activeInvoices);
      setLocations(locsData || []);
      setPackages(pkgsData || []);
      setWalletBalance(balanceData ?? 0);
      setBillingProfile(profileData || null);
    } catch (err) {
      console.error("[Dashboard] Error loading data:", err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchDashboardData();
    }, 0);
    return () => clearTimeout(timer);
  }, [fetchDashboardData]);

  // Primary active subscription
  const activeSubscription = subscriptions[selectedIndex] || subscriptions[0] || null;

  // Ensure invoices for the active subscription are loaded if not already fetched
  useEffect(() => {
    if (!activeSubscription?.id) return;
    invoiceService.getSubscriptionInvoices(activeSubscription.id).then((subInvoices) => {
      if (!subInvoices || subInvoices.length === 0) return;
      setInvoices((prev) => {
        const seen = new Set(prev.map((i) => i.id));
        const newOnes = subInvoices.filter((i) => !seen.has(i.id));
        if (newOnes.length === 0) return prev;
        const combined = [...prev, ...newOnes];
        combined.sort((a, b) => {
          const timeA = new Date(a.created_at || a.paid_at || 0).getTime();
          const timeB = new Date(b.created_at || b.paid_at || 0).getTime();
          return timeB - timeA;
        });
        return combined;
      });
    });
  }, [activeSubscription?.id]);

  // Resolve package details
  const getPackageDetails = (sub: SubscriptionResItem | null) => {
    if (!sub) return { id: "", name: "Chef-Crafted Meal Plan" };
    if (sub.package_name) return { id: sub.package_id || "", name: sub.package_name };
    if (sub.package?.name) return { id: sub.package.id || sub.package_id || "", name: sub.package.name };

    const pkgId = sub.package_id || (sub as unknown as Record<string, unknown>).packageId;
    if (pkgId) {
      const found = packages.find((p) => p.id === pkgId);
      if (found?.name) return { id: found.id, name: found.name };
    }

    // Try finding which package contains this plan
    const planId = sub.subscription_plan_id || (sub as unknown as Record<string, unknown>).plan_id || (sub as unknown as Record<string, unknown>).planId;
    if (planId) {
      const foundByPlan = packages.find((p) =>
        p.plans?.some((pl) => pl.plan_id === planId || (pl as unknown as Record<string, unknown>).id === planId)
      );
      if (foundByPlan?.name) return { id: foundByPlan.id, name: foundByPlan.name };
    }

    return { id: "", name: "Chef-Crafted Meal Plan" };
  };

  const getPackageName = (sub: SubscriptionResItem | null) => getPackageDetails(sub).name;

  // Resolve plan details
  const getPlanDetails = (sub: SubscriptionResItem | null) => {
    if (!sub) {
      return {
        name: "Monthly Plan",
        durationLabel: "20 Weekdays",
        billingCycle: "MONTHLY",
        durationLimit: 20,
        type: "Fixed Duration",
        fullLabel: "Monthly (20 Weekdays)",
      };
    }

    if (sub.plan_name) {
      return {
        name: sub.plan_name,
        durationLabel: sub.plan_name,
        billingCycle: "MONTHLY",
        durationLimit: 20,
        type: "Fixed Duration",
        fullLabel: sub.plan_name,
      };
    }
    if (sub.plan?.name) {
      return {
        name: sub.plan.name,
        durationLabel: sub.plan.name,
        billingCycle: "MONTHLY",
        durationLimit: 20,
        type: "Fixed Duration",
        fullLabel: sub.plan.name,
      };
    }

    const planId = sub.subscription_plan_id || (sub as unknown as Record<string, unknown>).plan_id || (sub as unknown as Record<string, unknown>).planId;
    const pkgId = sub.package_id || (sub as unknown as Record<string, unknown>).packageId;

    // 1. Matched package plans
    if (pkgId) {
      const foundPkg = packages.find((p) => p.id === pkgId);
      if (foundPkg?.plans) {
        const found = foundPkg.plans.find(
          (pl) => pl.plan_id === planId || (pl as unknown as Record<string, unknown>).id === planId
        );
        if (found) {
          const duration = found.duration_limit
            ? `${found.duration_limit} Weekdays`
            : found.billing_cycle || "";
          return {
            name: found.name,
            durationLabel: duration,
            billingCycle: found.billing_cycle || "MONTHLY",
            durationLimit: found.duration_limit || 20,
            type: found.type || "Fixed Duration",
            fullLabel: duration ? `${found.name} (${duration})` : found.name,
          };
        }
      }
    }

    // 2. All package plans
    for (const pkg of packages) {
      if (pkg.plans) {
        const found = pkg.plans.find(
          (pl) => pl.plan_id === planId || (pl as unknown as Record<string, unknown>).id === planId
        );
        if (found) {
          const duration = found.duration_limit
            ? `${found.duration_limit} Weekdays`
            : found.billing_cycle || "";
          return {
            name: found.name,
            durationLabel: duration,
            billingCycle: found.billing_cycle || "MONTHLY",
            durationLimit: found.duration_limit || 20,
            type: found.type || "Fixed Duration",
            fullLabel: duration ? `${found.name} (${duration})` : found.name,
          };
        }
      }
    }

    return {
      name: "Standard Meal Plan",
      durationLabel: "20 Weekdays",
      billingCycle: "MONTHLY",
      durationLimit: 20,
      type: "Fixed Duration",
      fullLabel: "Monthly (20 Weekdays)",
    };
  };

  const getPlanLabel = (sub: SubscriptionResItem | null) => getPlanDetails(sub).fullLabel;

  const isCustomSub = (sub: SubscriptionResItem | null) => {
    if (!sub) return false;
    const catalogPlan = packages
      .find((p) => p.id === sub.package_id)
      ?.plans?.find((pl) => pl.plan_id === sub.subscription_plan_id);
    if (catalogPlan?.type) return catalogPlan.type.toUpperCase() === "CUSTOM";
    return typeof sub.purchased_days === "number" && sub.purchased_days > 0;
  };

  // Default address
  const defaultAddress =
    locations.find((l) => l.is_default)?.address ||
    locations[0]?.address ||
    (billingProfile?.address
      ? `${billingProfile.address}${billingProfile.city ? `, ${billingProfile.city}` : ""}`
      : "Colombo 03 • Doorstep Delivery");

  const handleToggleAutoRenew = async (enabled: boolean) => {
    if (!activeSubscription) return;
    try {
      if (!enabled) {
        await subscriptionService.cancelAutoRenewal(activeSubscription.id);
        toast.success("Auto-renewal turned off.");
      }
      await fetchDashboardData();
    } catch (err) {
      console.error("Failed to update auto-renew:", err);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelModalSubId) return;
    setIsCancelling(true);
    try {
      await subscriptionService.cancelSubscription(cancelModalSubId);
      toast.success("Subscription cancelled.");
      setCancelModalSubId(null);
      await fetchDashboardData();
    } catch (err) {
      console.error("Failed to cancel subscription:", err);
    } finally {
      setIsCancelling(false);
    }
  };

  const displayName = billingProfile?.first_name
    ? `${billingProfile.first_name} ${billingProfile.last_name || ""}`.trim()
    : user?.name
      ? user.name
      : user?.email
        ? user.email.split("@")[0]
        : "Customer";

  // Calculate stats
  const totalInvoicesCount = invoices.length;
  const isPlanActive = activeSubscription && activeSubscription.status?.toUpperCase() === "ACTIVE";

  // Calculate delivery stats dynamically from active subscription dates
  const { totalPlanDays, daysDeliveredCount, remainingDaysCount } = (() => {
    if (!isPlanActive || !activeSubscription) {
      return { totalPlanDays: 20, daysDeliveredCount: 0, remainingDaysCount: 0 };
    }

    const startStr = activeSubscription.started_at || activeSubscription.created_at;
    const dueStr = activeSubscription.valid_until || activeSubscription.next_billing_date;

    if (!startStr || !dueStr) {
      return { totalPlanDays: 20, daysDeliveredCount: 14, remainingDaysCount: 6 };
    }

    const s = new Date(startStr.split("T")[0]);
    const d = new Date(dueStr.split("T")[0]);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    if (isNaN(s.getTime()) || isNaN(d.getTime()) || d <= s) {
      return { totalPlanDays: 20, daysDeliveredCount: 14, remainingDaysCount: 6 };
    }

    let total = 0;
    let delivered = 0;
    const cur = new Date(s);
    while (cur <= d) {
      const dow = cur.getDay();
      if (dow >= 1 && dow <= 5) {
        total++;
        if (cur < today) delivered++;
      }
      cur.setDate(cur.getDate() + 1);
    }

    return {
      totalPlanDays: Math.max(1, total),
      daysDeliveredCount: delivered,
      remainingDaysCount: Math.max(0, total - delivered),
    };
  })();

  const profileIncompletePercent =
    billingProfile && !billingProfile.profile_complete
      ? calculateProfileCompletion({
          firstName: billingProfile.first_name,
          lastName: billingProfile.last_name,
          phone: billingProfile.phone,
          address: billingProfile.address,
          city: billingProfile.city,
        }).percentage
      : null;

  if (isMobile === null) {
    return <div className="h-64 animate-pulse rounded-3xl bg-slate-200/60" aria-busy="true" />;
  }

  if (isMobile) {
    // Calendar / meal-request view: full-screen style with an app bar and back button
    if (viewTab === "calendar" && isPlanActive && activeSubscription) {
      return (
        <div className="font-poppins space-y-4 animate-in fade-in slide-in-from-right-4 duration-300">
          <div className="sticky top-16 z-10 -mx-4 flex items-center gap-2 border-b border-slate-200/80 bg-[#F7F6F2]/95 px-4 py-2.5 backdrop-blur-xl">
            <button
              type="button"
              onClick={() => setViewTab("card")}
              aria-label="Back to overview"
              className="flex h-10 w-10 touch-manipulation items-center justify-center rounded-full bg-white text-slate-700 shadow-xs active:bg-slate-100"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate font-oswald text-base font-bold uppercase leading-tight tracking-tight text-neutral-900">
                {isCustomSub(activeSubscription) ? "Delivery calendar" : "Meal requests"}
              </h1>
              <p className="truncate text-[11px] text-slate-500">{getPackageName(activeSubscription)}</p>
            </div>
          </div>

          {isCustomSub(activeSubscription) ? (
            <SubscriptionCalendar
              key={activeSubscription.id}
              subscription={activeSubscription}
              locations={locations}
              onUpdated={(updated) =>
                setSubscriptions((prev) =>
                  prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s))
                )
              }
            />
          ) : (
            <SubscriptionCalendarView
              subscription={activeSubscription}
              packageName={getPackageName(activeSubscription)}
              planName={getPlanDetails(activeSubscription).name}
              planDurationLabel={getPlanLabel(activeSubscription)}
              deliveryAddress={defaultAddress}
              onBackToOverview={() => setViewTab("card")}
            />
          )}
        </div>
      );
    }

    return (
      <DashboardMobileView
        displayName={displayName}
        isLoading={isLoading}
        isPlanActive={Boolean(isPlanActive)}
        profileIncompletePercent={profileIncompletePercent}
        tabs={subscriptions.map((sub) => ({
          id: sub.id,
          packageName: getPackageName(sub),
          planName: getPlanDetails(sub).name,
          isCustom: isCustomSub(sub),
        }))}
        selectedIndex={selectedIndex}
        onSelectTab={setSelectedIndex}
        subscription={activeSubscription}
        packageName={getPackageName(activeSubscription)}
        planName={getPlanDetails(activeSubscription).name}
        isCustom={isCustomSub(activeSubscription)}
        totalDays={totalPlanDays}
        daysDelivered={daysDeliveredCount}
        remainingDays={remainingDaysCount}
        deliveryAddress={defaultAddress}
        walletBalance={walletBalance}
        invoicesCount={totalInvoicesCount}
        onToggleAutoRenew={handleToggleAutoRenew}
        onConfirmCancel={async () => {
          if (!activeSubscription) return;
          await subscriptionService.cancelSubscription(activeSubscription.id);
          toast.success("Subscription cancelled.");
          await fetchDashboardData();
        }}
        onOpenCalendar={() => setViewTab("calendar")}
      />
    );
  }

  return (
    <div className="space-y-8 animate-in fade-in duration-300 font-poppins">
      {/* ─── 1. Welcome Greeting Banner ─── */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="font-oswald text-xs font-bold uppercase tracking-wider text-[#15803D] bg-emerald-50 border border-emerald-200 px-3 py-0.5 rounded-full inline-flex items-center gap-1.5 shadow-2xs">
              <span className="w-1.5 h-1.5 rounded-full bg-[#36D068] animate-ping" />
              {isPlanActive ? "Daily Fuel Active" : "Customer Dashboard"}
            </span>
          </div>
          <h1 className="font-oswald text-3xl sm:text-4xl font-black uppercase text-neutral-900 tracking-tight leading-tight">
            Welcome back, {displayName} 👋
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-1 font-normal">
            Here is your daily meal schedule, subscription progress, and recent deliveries.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <Link
            href="/plans"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-50 text-neutral-800 font-oswald font-bold text-xs uppercase tracking-wider border border-slate-200 shadow-2xs transition-all active:scale-95"
          >
            <Compass className="w-4 h-4 text-[#36D068]" />
            <span>Browse Plans</span>
          </Link>
        </div>
      </div>

      {/* Profile completion prompt if address or phone is missing */}
      {billingProfile && !billingProfile.profile_complete && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-500/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-amber-950">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-700 flex items-center justify-center shrink-0">
              <AlertCircle className="w-5 h-5 text-amber-700" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <p className="text-xs font-bold font-oswald uppercase tracking-wider text-amber-900">
                  Action Required: Registration Details Incomplete
                </p>
                <span className="px-2 py-0.5 rounded-full bg-amber-600/20 text-amber-900 font-oswald text-[10px] font-bold">
                  {profileIncompletePercent}% Complete
                </span>
              </div>
              <p className="text-xs text-amber-800/90 font-medium mt-0.5">
                Complete your delivery street address and contact phone on your profile to activate morning deliveries.
              </p>
            </div>
          </div>
          <Link
            href="/profile"
            className="self-start sm:self-auto px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-oswald text-xs font-bold uppercase tracking-wider transition-all shadow-xs shrink-0"
          >
            Complete Profile Details →
          </Link>
        </div>
      )}

      {/* ─── 2. Active Subscription Card & Delivery Calendar Spotlight ─── */}
      <div className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {subscriptions.length > 1 ? (
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              <span className="text-xs font-semibold text-slate-500 shrink-0">
                Active Subscriptions ({subscriptions.length}):
              </span>
              {subscriptions.map((sub, idx) => {
                const pkgName = getPackageName(sub);
                const planInfo = getPlanDetails(sub);
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setSelectedIndex(idx)}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-oswald font-bold uppercase tracking-wider transition-all shrink-0 cursor-pointer ${
                      selectedIndex === idx
                        ? "bg-[#36D068] text-black shadow-md shadow-[#36D068]/20"
                        : "bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 shadow-2xs"
                    }`}
                  >
                    <span>{pkgName}</span>
                    <span className="opacity-70 font-normal ml-1">• {planInfo.name}</span>
                    <span
                      className={`ml-1.5 text-[9px] px-1.5 py-0.5 rounded-full border ${
                        isCustomSub(sub)
                          ? "bg-amber-50 text-amber-700 border-amber-200"
                          : "bg-sky-50 text-sky-700 border-sky-200"
                      }`}
                    >
                      {isCustomSub(sub) ? "Custom" : "Fixed"}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div />
          )}

          {/* View Mode Toggle (Summary vs Calendar) */}
          {isPlanActive && (
            <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-2xl w-fit self-start sm:self-center shrink-0">
              <button
                type="button"
                onClick={() => setViewTab("card")}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-oswald text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  viewTab === "card"
                    ? "bg-white text-neutral-900 shadow-xs"
                    : "text-slate-600 hover:text-neutral-900"
                }`}
              >
                <span>Plan Summary</span>
              </button>

              <button
                type="button"
                onClick={() => setViewTab("calendar")}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl font-oswald text-xs font-bold uppercase tracking-wider transition-all cursor-pointer ${
                  viewTab === "calendar"
                    ? "bg-white text-neutral-900 shadow-xs"
                    : "text-slate-600 hover:text-neutral-900"
                }`}
              >
                <CalendarIcon className="w-3.5 h-3.5 text-[#15803D]" />
                <span>
                  {isCustomSub(activeSubscription)
                    ? "Delivery Calendar"
                    : "Meal Cancellations and Optional Meal Requests"}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Inline View: Calendar OR Plan Card */}
        {viewTab === "calendar" && isPlanActive && activeSubscription && isCustomSub(activeSubscription) ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => setViewTab("card")}
              className="text-xs font-oswald font-bold uppercase tracking-wider text-[#15803D] hover:underline cursor-pointer"
            >
              ← Back to Plan Summary
            </button>
            <SubscriptionCalendar
              key={activeSubscription.id}
              subscription={activeSubscription}
              locations={locations}
              onUpdated={(updated) =>
                setSubscriptions((prev) =>
                  prev.map((s) => (s.id === updated.id ? { ...s, ...updated } : s))
                )
              }
            />
          </div>
        ) : viewTab === "calendar" && isPlanActive ? (
          <SubscriptionCalendarView
            subscription={activeSubscription}
            packageName={getPackageName(activeSubscription)}
            planName={getPlanDetails(activeSubscription).name}
            planDurationLabel={getPlanLabel(activeSubscription)}
            deliveryAddress={defaultAddress}
            onBackToOverview={() => setViewTab("card")}
          />
        ) : (
          <ActivePlanCard
            subscription={activeSubscription}
            packageName={getPackageName(activeSubscription)}
            planName={getPlanDetails(activeSubscription).name}
            planDurationLabel={getPlanLabel(activeSubscription)}
            planType={isCustomSub(activeSubscription) ? "Custom" : "Fixed"}
            billingCycle={getPlanDetails(activeSubscription).billingCycle}
            totalDays={totalPlanDays}
            daysDelivered={daysDeliveredCount}
            deliveryAddress={defaultAddress}
            onToggleAutoRenew={handleToggleAutoRenew}
            onCancelPlan={
              activeSubscription ? () => setCancelModalSubId(activeSubscription.id) : undefined
            }
            onOpenCalendar={() => setViewTab("calendar")}
            isLoading={isLoading}
          />
        )}
      </div>

      {/* ─── 3. Key Performance Metric Cards ─── */}
      <KpiMetricCards
        totalMealsDelivered={daysDeliveredCount}
        remainingDays={remainingDaysCount}
        walletBalance={walletBalance}
        totalInvoicesCount={totalInvoicesCount}
        isLoading={isLoading}
      />

      {/* ─── 4. Quick Actions Hub ─── */}
      <QuickActionsHub />

      {/* Cancel Plan Confirmation Modal */}
      {cancelModalSubId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200 font-poppins">
          <div className="bg-white border border-slate-200 rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-5">
            <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto text-rose-600">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <div className="text-center space-y-1.5">
              <h3 className="text-lg font-oswald font-bold uppercase text-neutral-900">Cancel Meal Subscription?</h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Are you sure you want to cancel this plan? Your weekday morning meal deliveries will stop after the current active cycle.
              </p>
            </div>

            <div className="flex items-center gap-3 pt-2">
              <button
                type="button"
                disabled={isCancelling}
                onClick={() => setCancelModalSubId(null)}
                className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold rounded-xl border border-slate-200 transition-colors"
              >
                Keep Plan
              </button>
              <button
                type="button"
                disabled={isCancelling}
                onClick={handleConfirmCancel}
                className="flex-1 py-2.5 px-4 bg-rose-600 hover:bg-rose-500 text-white font-oswald text-xs font-bold uppercase tracking-wider rounded-xl shadow-md shadow-rose-600/20 transition-all"
              >
                {isCancelling ? "Cancelling..." : "Confirm Cancel"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
