import {
  BadgeCheck,
  Briefcase,
  CalendarDays,
  Clock,
  CreditCard,
  LayoutDashboard,
  ListChecks,
  Lock,
  LogOut,
  MessageSquare,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
  Tags,
  User,
  Wallet,
  XCircle,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate, useLocation, Outlet } from "react-router-dom";
import toast from "react-hot-toast";

import {
  DashboardShell,
  type NavItem,
} from "@/components/layout/DashboardShell";
import { useProviderCompletion } from "@/hooks/useProviderCompletion";
import { ProfileCompletionModal } from "@/components/provider/ProfileCompletionModal";
import { Logo } from "@/components/shared/primitives";
import { SiteFooter } from "@/components/SiteFooter";
import { Button } from "@/components/ui/button";
import { useAuthSession } from "@/hooks/useAuth";
import { providerApi } from "@/services/provider";
import { customerApi, userApi } from "@/services/customer";
import { resolveMediaUrl } from "@/utils/mediaUrl";
import { providerAccessStore } from "@/store/providerAccessStore";
import { useProviderAccess } from "@/hooks/useProviderAccess";
import { tokenStorage } from "@/utils/tokenStorage";

/**
 * Check whether a provider has been verified/approved.
 *
 * Supports multiple values because the backend may return:
 * - boolean true
 * - numeric 1
 * - "verified"
 * - "approved"
 * - onboarding statuses that indicate approval
 */
function checkIsVerified(
  verifiedRaw: unknown,
  statusRaw: unknown
): boolean {
  if (verifiedRaw === true || verifiedRaw === 1) {
    return true;
  }

  const dbVerified = String(verifiedRaw || "")
    .toLowerCase()
    .trim();

  const status = String(statusRaw || "")
    .toLowerCase()
    .trim();

  if (
    dbVerified === "verified" ||
    dbVerified === "approved"
  ) {
    return true;
  }

  if (
    status === "profile_completed" ||
    status === "admin_approved_profile_incomplete"
  ) {
    return true;
  }

  return false;
}

/**
 * Restricted state shown to providers who are not yet approved.
 */
function ProviderRestrictedState({
  profile,
  user,
  onRefresh,
  onSignOut,
  refreshing,
}: {
  profile: any;
  user: any;
  onRefresh: () => void;
  onSignOut: () => void;
  refreshing: boolean;
}) {
  const dbVerified = String(
    profile?.verified ||
    user?.provider?.verified ||
    ""
  )
    .toLowerCase()
    .trim();

  const isRejected = dbVerified === "rejected";

  const rejectionReason = profile?.rejection_reason;

  const businessName =
    profile?.business_name ||
    user?.provider?.business_name ||
    "Provider Business";

  const fullName =
    user?.full_name ||
    profile?.user?.full_name ||
    "Applicant";

  const email =
    user?.email ||
    profile?.user?.email ||
    "";

  return (
    <div className="flex min-h-screen flex-col justify-between bg-background text-foreground">
      {/* Top Header */}
      <header className="sticky top-0 z-50 border-b border-border/80 bg-background/95 backdrop-blur-md">
        <div className="container-page flex h-16 items-center justify-between px-4 sm:px-8">
          <Logo />

          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-warning/15 px-3 py-1 text-xs font-semibold text-warning">
              <Lock size={12} />
              Verification Restricted
            </span>

            <Button
              variant="ghost"
              size="sm"
              onClick={onSignOut}
              className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground"
            >
              <LogOut size={14} />

              <span className="hidden sm:inline">
                Sign Out
              </span>
            </Button>
          </div>
        </div>
      </header>

      {/* Main Restricted Card */}
      <main className="flex flex-1 items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-lg rounded-3xl border border-border bg-card p-6 text-center shadow-xl transition-all sm:p-8">
          {/* Status Icon */}
          <div className="mx-auto mb-6 flex size-20 items-center justify-center rounded-3xl bg-muted/60 shadow-inner">
            {isRejected ? (
              <div className="grid size-16 place-items-center rounded-2xl bg-destructive/10 text-destructive">
                <XCircle size={36} />
              </div>
            ) : (
              <div className="grid size-16 place-items-center rounded-2xl bg-warning/10 text-warning">
                <ShieldAlert size={36} />
              </div>
            )}
          </div>

          {/* Heading */}
          <h2 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
            {isRejected
              ? "Application Not Approved"
              : "Account Pending Admin Verification"}
          </h2>

          {/* Description */}
          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            {isRejected
              ? "Your provider account application was reviewed and could not be approved at this time. Access to normal provider panel features remains restricted."
              : "Your provider application has been submitted and is under review by our administration team. You cannot access the Provider Panel features until approved."}
          </p>

          {/* Rejection Reason */}
          {isRejected && rejectionReason && (
            <div className="mt-5 rounded-2xl border border-destructive/20 bg-destructive/5 p-4 text-left text-xs text-destructive">
              <strong className="mb-1 block font-semibold">
                Reason for Rejection:
              </strong>

              <p>{rejectionReason}</p>
            </div>
          )}

          {/* Account & Status Summary */}
          <div className="mt-6 space-y-2.5 rounded-2xl border border-border/80 bg-muted/30 p-4 text-left text-xs text-muted-foreground sm:p-5">
            {/* Business */}
            <div className="flex items-center justify-between border-b border-border/60 pb-2">
              <span className="font-semibold text-foreground">
                Business:
              </span>

              <span className="font-medium text-foreground">
                {businessName}
              </span>
            </div>

            {/* Applicant */}
            <div className="flex items-center justify-between border-b border-border/60 pb-2">
              <span className="font-semibold text-foreground">
                Applicant:
              </span>

              <span className="text-foreground">
                {fullName}
              </span>
            </div>

            {/* Email */}
            {email && (
              <div className="flex items-center justify-between border-b border-border/60 pb-2">
                <span className="font-semibold text-foreground">
                  Email:
                </span>

                <span className="text-foreground">
                  {email}
                </span>
              </div>
            )}

            {/* Status */}
            <div className="flex items-center justify-between pt-1">
              <span className="font-semibold text-foreground">
                Status:
              </span>

              {isRejected ? (
                <span className="inline-flex items-center rounded-full bg-destructive/15 px-2.5 py-0.5 font-bold text-destructive">
                  Rejected
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2.5 py-0.5 font-bold text-warning">
                  <Clock size={12} />
                  Pending Admin Approval
                </span>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <Button
              onClick={onRefresh}
              disabled={refreshing}
              className="w-full gap-2 sm:w-auto"
            >
              <RefreshCw
                size={16}
                className={
                  refreshing
                    ? "animate-spin"
                    : ""
                }
              />

              {refreshing
                ? "Checking Status..."
                : "Check Approval Status"}
            </Button>

            <Button
              variant="outline"
              onClick={onSignOut}
              className="w-full gap-2 sm:w-auto"
            >
              <LogOut size={16} />
              Sign Out
            </Button>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}

/**
 * Provider nav — M3 Marketplace / Service-connect routes.
 */
export const providerNav: NavItem[] = [
  { to: "/provider/dashboard", label: "Dashboard", icon: LayoutDashboard, exact: true },
  {
    to: "/provider/pricing",
    label: "Services & Pricing",
    icon: Tags,
    matchPaths: ["/provider/pricing", "/provider/services-pricing"],
  },
  { to: "/provider/availability", label: "Availability", icon: CalendarDays },
  { to: "/appointments", label: "Schedule", icon: CalendarDays },
  {
    to: "/provider/opportunities",
    label: "Custom Requests",
    icon: ListChecks,
    matchPaths: ["/provider/opportunities", "/provider/custom-requests"],
  },
  {
    to: "/provider/jobs",
    label: "Active Jobs",
    icon: Briefcase,
    matchPaths: ["/provider/jobs", "/provider/orders", "/provider/order"],
  },
  { to: "/messages", label: "Messages", icon: MessageSquare, matchPaths: ["/messages"] },
  { to: "/provider/subscription", label: "Subscription", icon: CreditCard, exact: true },
  { to: "/provider/earnings", label: "Earnings", icon: Wallet, matchPaths: ["/provider/earnings"] },
  { to: "/provider/featured", label: "Featured Listings", icon: Sparkles, matchPaths: ["/provider/featured", "/provider/sponsored"] },
  {
    to: "/provider/profile",
    label: "Business Profile",
    icon: BadgeCheck,
    matchPaths: ["/provider/profile", "/provider/profile-settings"],
  },
];

/**
 * Customer nav — mapped to application routes.
 */
export const customerNav: NavItem[] = [
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { to: "/search", label: "Find a Pro", icon: Search, matchPaths: ["/search", "/book"] },
  {
    to: "/customer/bookings",
    label: "My Bookings",
    icon: Briefcase,
    matchPaths: [
      "/customer/bookings",
      "/appointments",
      "/order",
      "/booking",
      "/report-issue",
    ],
  },
  {
    to: "/projects",
    label: "Custom Requests",
    icon: PlusCircle,
    matchPaths: ["/projects"],
  },
  {
    to: "/messages",
    label: "Messages",
    icon: MessageSquare,
    matchPaths: ["/messages"],
  },
  {
    to: "/customer/payments",
    label: "Payments",
    icon: CreditCard,
    matchPaths: ["/customer/payments", "/payments"],
  },
  {
    to: "/customer/reviews",
    label: "Reviews",
    icon: Star,
    matchPaths: ["/customer/reviews", "/rating"],
  },
  {
    to: "/profile",
    label: "My Profile",
    icon: User,
    matchPaths: ["/profile"],
  },
];

/**
 * Pick navigation items by label.
 */
const pick = (
  nav: NavItem[],
  labels: string[]
) =>
  labels
    .map((label) =>
      nav.find(
        (item) => item.label === label
      )
    )
    .filter(
      (item): item is NavItem =>
        Boolean(item)
    );

/**
 * Unwrap common API response shapes.
 */
function unwrapData<T = unknown>(
  res: unknown
): T {
  if (
    res &&
    typeof res === "object" &&
    "data" in (res as object)
  ) {
    return (
      (res as { data: T }).data ?? res
    ) as T;
  }

  return res as T;
}

/**
 * Generate initials for account avatar.
 */
function initialsFrom(name: string) {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (!parts.length) {
    return "US";
  }

  if (parts.length === 1) {
    return parts[0]
      .slice(0, 2)
      .toUpperCase();
  }

  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

const ALLOWED_INCOMPLETE_PROVIDER_PATHS = [
  "/provider/profile",
  "/provider/profile-settings",
  "/provider/pricing",
  "/provider/services-pricing",
  "/provider/availability",
];

/**
 * Provider portal shell — sidebar + top bar.
 */
export function ProviderPortal({ children }: { children?: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();

  const {
    user,
    logout,
    fetchMe,
  } = useAuthSession();

  const { isSuspended, suspendReason } = useProviderAccess();

  const {
    completion,
    isComplete,
    percentage,
    showModal,
    openModal,
    closeModal,
    updateFromData,
  } = useProviderCompletion(true);

  const [accountName, setAccountName] =
    useState(
      user?.full_name || "Provider"
    );

  const [accountRole, setAccountRole] =
    useState("Professional");

  const [
    fetchedAvatarUrl,
    setFetchedAvatarUrl,
  ] = useState<string | undefined>();

  const [
    providerProfile,
    setProviderProfile,
  ] = useState<any>(
    user?.provider || null
  );

  const [loading, setLoading] =
    useState(true);

  const [refreshing, setRefreshing] =
    useState(false);

  const fetchProfile = async (
    isManualCheck = false
  ) => {
    if (isManualCheck) {
      setRefreshing(true);
    }

    try {
      const res =
        await providerApi.getMyMarketplaceProfile();

      const profile =
        unwrapData<any>(res);

      if (profile) {
        setProviderProfile(profile);
        updateFromData(profile, user);

        const name =
          profile.business_name ||
          profile.user?.full_name ||
          user?.full_name ||
          "Provider";

        const locationStr = [
          profile.city,
          profile.state,
        ]
          .filter(Boolean)
          .join(", ");

        setAccountName(name);

        setAccountRole(
          locationStr
            ? `Professional · ${locationStr}`
            : "Professional"
        );

        const photo =
          profile.user?.profile_image ||
          profile.profile_photo ||
          user?.profile_image ||
          user?.profile_photo;

        setFetchedAvatarUrl(
          photo ? resolveMediaUrl(String(photo)) || undefined : undefined
        );
      }

      await Promise.all([
        fetchMe(),
        providerAccessStore.fetchSubscriptionAccess(),
      ]);

      if (isManualCheck) {
        const verified =
          checkIsVerified(
            profile?.verified ||
            user?.provider?.verified,
            profile?.onboarding_status ||
            user?.onboarding_status
          );

        if (verified) {
          toast.success(
            "Your provider account has been verified! Welcome to the Provider Panel."
          );
        } else {
          toast.error(
            "Your profile is still pending admin verification. Please check back later."
          );
        }
      }
    } catch {
      if (user?.full_name) {
        setAccountName(user.full_name);
      }
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchProfile();

    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    user?.full_name,
    user?.profile_image,
    user?.profile_photo,
  ]);

  const handleSignOut = async () => {
    closeModal();
    await logout();

    navigate("/login", {
      replace: true,
    });
  };

  const dbVerified = String(
    providerProfile?.verified || user?.provider?.verified || ""
  )
    .toLowerCase()
    .trim();
  const isRejected = dbVerified === "rejected";

  /**
   * Check if current route is allowed when profile is incomplete
   */
  const isAllowedPath = ALLOWED_INCOMPLETE_PROVIDER_PATHS.some((p) =>
    location.pathname.startsWith(p)
  );

  // If provider account is suspended, clear token and immediately redirect to login
  useEffect(() => {
    if (isSuspended) {
      toast.error("Your provider account has been suspended by administration.");
      tokenStorage.clearSession();
      navigate("/login", { replace: true });
    }
  }, [isSuspended, navigate]);

  // If provider profile is incomplete, restrict access and redirect to profile
  useEffect(() => {
    if (!loading && !isComplete && !isAllowedPath && !isRejected && !isSuspended) {
      navigate("/provider/profile", { replace: true });
      openModal(location.pathname);
    }
  }, [loading, isComplete, isAllowedPath, isRejected, isSuspended, navigate, openModal, location.pathname]);

  const [hasActiveSub, setHasActiveSub] = useState<boolean | null>(null);
  const [subEndDate, setSubEndDate] = useState<string | null>(null);

  const checkSubscription = async () => {
    try {
      const { subscriptionApi } = await import("@/services/payment");
      const res: any = await subscriptionApi.getProviderSubscription().catch(() => null);
      const data = res?.data ?? res;
      const sub = data?.subscription;
      const active = Boolean(sub && sub.status === "active" && (!sub.end_date || new Date(sub.end_date).getTime() > Date.now()));
      setHasActiveSub(active);
      setSubEndDate(active && sub?.end_date ? sub.end_date : null);
    } catch {
      setHasActiveSub(null);
    }
  };

  useEffect(() => {
    checkSubscription();
  }, [location.pathname]);

  useEffect(() => {
    const onSubUpdated = () => {
      fetchProfile(true);
      checkSubscription();
    };
    window.addEventListener("subscription:updated", onSubUpdated);
    return () => window.removeEventListener("subscription:updated", onSubUpdated);
  }, []);

  useEffect(() => {
    if (!subEndDate) return;
    const ms = new Date(subEndDate).getTime() - Date.now() + 1000;
    if (ms <= 0 || ms > 24 * 60 * 60 * 1000) return;
    const timer = setTimeout(() => {
      checkSubscription();
    }, ms);
    return () => clearTimeout(timer);
  }, [subEndDate]);

  // If provider has no active subscription (plan ended/inactive), freeze access and redirect to /provider/subscription
  useEffect(() => {
    if (
      !loading &&
      !isRejected &&
      !isSuspended &&
      hasActiveSub === false &&
      !location.pathname.startsWith("/provider/subscription")
    ) {
      toast.error("Your subscription plan has ended or is inactive. Please subscribe to a plan to continue.");
      navigate("/provider/subscription", { replace: true });
    }
  }, [loading, isRejected, isSuspended, hasActiveSub, location.pathname, navigate]);

  /**
   * Only block completely with restricted screen if rejected by admin
   */
  if (!loading && isRejected) {
    return (
      <ProviderRestrictedState
        profile={providerProfile}
        user={user}
        onRefresh={() =>
          fetchProfile(true)
        }
        onSignOut={handleSignOut}
        refreshing={refreshing}
      />
    );
  }

  const userPhoto =
    user?.profile_image !== undefined
      ? user.profile_image
      : user?.profile_photo;

  const avatarUrl =
    userPhoto !== undefined
      ? (userPhoto ? resolveMediaUrl(userPhoto) || undefined : undefined)
      : fetchedAvatarUrl;

  // Mark non-completion items as restricted when profile is incomplete
  const computedNav = providerNav.map((item) => {
    const isItemAllowed = ALLOWED_INCOMPLETE_PROVIDER_PATHS.some(
      (p) =>
        item.to.startsWith(p) ||
        (item.matchPaths && item.matchPaths.some((mp) => p.startsWith(mp)))
    );
    return {
      ...item,
      restricted: !isComplete && !isItemAllowed,
    };
  });

  const handleRestrictedNavClick = (item: NavItem) => {
    openModal(item.to);
  };

  return (
    <DashboardShell
      nav={computedNav}
      bottomNav={pick(computedNav, [
        "Dashboard",
        "Custom Requests",
        "Active Jobs",
        "Messages",
        "Earnings",
      ])}
      title="Provider Portal"
      accountName={accountName}
      accountRole={accountRole}
      avatarUrl={avatarUrl}
      profileLink="/provider/profile"
      onSignOut={handleSignOut}
      accountInitials={initialsFrom(
        accountName
      )}
      storyRing={{ percentage, isComplete }}
      onRestrictedNavClick={handleRestrictedNavClick}
    >
      <ProfileCompletionModal
        open={showModal}
        onOpenChange={(val) => !val && closeModal()}
        canDismiss={isAllowedPath}
      />
      {isSuspended && (
        <div className="mb-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-xs font-semibold text-destructive flex flex-wrap items-center justify-between gap-2 shadow-sm">
          <div className="flex items-center gap-2">
            <ShieldAlert size={18} className="shrink-0 text-destructive" />
            <span>
              Your provider account is currently <strong>SUSPENDED</strong> by administration. Reason: <span className="font-normal italic">{suspendReason || "Policy compliance review"}</span>
            </span>
          </div>
          <a href="mailto:support@hollis.com?subject=Provider Account Suspension Appeal" className="underline hover:opacity-80 font-bold shrink-0">
            Contact Support
          </a>
        </div>
      )}
      {children ?? <Outlet />}
    </DashboardShell>
  );
}

/**
 * Customer portal shell — sidebar + top bar.
 */
export function CustomerPortal({ children }: { children?: ReactNode }) {
  const navigate = useNavigate();

  const {
    user,
    logout,
  } = useAuthSession();

  const [accountName, setAccountName] =
    useState(
      user?.full_name || "Customer"
    );

  const [accountRole, setAccountRole] =
    useState("Customer");

  const [
    fetchedAvatarUrl,
    setFetchedAvatarUrl,
  ] = useState<string | undefined>();

  useEffect(() => {
    let cancelled = false;

    const loadCustomerProfile =
      async () => {
        try {
          let profile: any = null;

          try {
            profile =
              unwrapData(
                await customerApi.getMyProfile()
              );
          } catch {
            profile =
              unwrapData(
                await userApi.getMyProfile()
              );
          }

          if (
            cancelled ||
            !profile
          ) {
            return;
          }

          const name =
            profile.full_name ||
            [
              profile.first_name,
              profile.last_name,
            ]
              .filter(Boolean)
              .join(" ") ||
            user?.full_name ||
            "Customer";

          const location = [
            profile.city,
            profile.state,
          ]
            .filter(Boolean)
            .join(", ");

          setAccountName(name);

          setAccountRole(
            location
              ? `Customer · ${location}`
              : "Customer"
          );

          const photo =
            profile.profile_image ||
            profile.profile_photo ||
            user?.profile_image ||
            user?.profile_photo;

          setFetchedAvatarUrl(
            photo ? resolveMediaUrl(String(photo)) || undefined : undefined
          );
        } catch {
          if (
            !cancelled &&
            user?.full_name
          ) {
            setAccountName(
              user.full_name
            );
          }
        }
      };

    loadCustomerProfile();

    return () => {
      cancelled = true;
    };
  }, [
    user?.full_name,
    user?.profile_image,
    user?.profile_photo,
  ]);

  const userStatus = String(user?.status || "").toLowerCase();
  const isCustomerSuspended =
    userStatus === "suspended" ||
    userStatus === "inactive" ||
    userStatus === "blocked";

  // If customer account is suspended, clear token and immediately redirect to login
  useEffect(() => {
    if (isCustomerSuspended) {
      toast.error("Your account has been suspended by administration.");
      tokenStorage.clearSession();
      navigate("/login", { replace: true });
    }
  }, [isCustomerSuspended, navigate]);

  const handleSignOut = async () => {
    await logout();

    navigate("/login", {
      replace: true,
    });
  };

  const userPhoto =
    user?.profile_image !== undefined
      ? user.profile_image
      : user?.profile_photo;

  const avatarUrl =
    userPhoto !== undefined
      ? (userPhoto ? resolveMediaUrl(userPhoto) || undefined : undefined)
      : fetchedAvatarUrl;

  return (
    <DashboardShell
      nav={customerNav}
      bottomNav={pick(customerNav, [
        "Dashboard",
        "My Bookings",
        "Custom Requests",
        "Messages",
        "My Profile",
      ])}
      title="Customer Portal"
      accountName={accountName}
      accountRole={accountRole}
      avatarUrl={avatarUrl}
      profileLink="/profile"
      onSignOut={handleSignOut}
      accountInitials={initialsFrom(
        accountName
      )}
    >
      {children ?? <Outlet />}
    </DashboardShell>
  );
}

/** Pick portal by role — useful for shared routes like /messages. */
export function RolePortal({ children }: { children?: ReactNode }) {
  const { isProvider } = useAuthSession();
  if (isProvider) return <ProviderPortal>{children ?? <Outlet />}</ProviderPortal>;
  return <CustomerPortal>{children ?? <Outlet />}</CustomerPortal>;
}

export default ProviderPortal;
