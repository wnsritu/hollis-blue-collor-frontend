import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Save, Loader2, Sparkles } from "lucide-react";
import toast from "react-hot-toast";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PageHeader, StatusPill } from "@/components/shared/primitives";
import { catalogApi } from "@/services/catalog";
import { providerApi } from "@/services/provider";
import { userApi } from "@/services/customer";
import type { Category } from "@/types/api/catalog";
import type { ProviderServiceConfig } from "@/types";
import { providerCompletionStore } from "@/store/providerCompletionStore";

function unwrapData<T>(res: any): T {
  if (!res) return res;
  let d = res.data !== undefined ? res.data : res;
  if (d && typeof d === "object" && d.data !== undefined && !Array.isArray(d)) {
    return d.data;
  }
  return d;
}

export default function ProviderPricing() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [provider, setProvider] = useState<any>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("");
  const [showAllSubcategories, setShowAllSubcategories] = useState<boolean>(false);

  const [openAccordions, setOpenAccordions] = useState<Record<string, boolean>>({});

  const customServiceNames = useMemo(() => {
    const raw = provider?.custom_specialty;
    if (!raw || !String(raw).trim()) return [];
    try {
      if (String(raw).startsWith("[")) {
        return JSON.parse(raw);
      }
    } catch {}
    return String(raw).split(",").map((s) => s.trim()).filter(Boolean);
  }, [provider?.custom_specialty]);
  const [pricingState, setPricingState] = useState<Record<string, ProviderServiceConfig>>({});
  const [priceErrors, setPriceErrors] = useState<Record<string, string>>({});

  const toggleAccordion = (subId: string) => {
    setOpenAccordions((prev) => ({
      ...prev,
      [subId]: !prev[subId],
    }));
  };

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [catRes, meRes, userRes] = await Promise.all([
        catalogApi.getTree().catch(() => null),
        providerApi.getMyMarketplaceProfile().catch(() => null),
        userApi.getMyProfile().catch(() => null),
      ]);

      const cats = unwrapData<Category[]>(catRes);
      if (Array.isArray(cats)) setCategories(cats);

      const pData = unwrapData<any>(meRes) || unwrapData<any>(userRes)?.provider;
      setProvider(pData);

      // Resolve provider's primary category ID
      const explicitCatId =
        pData?.category_id || pData?.category?.id || pData?.sub_category?.category_id;
      let initialCatId = "";
      if (explicitCatId && Array.isArray(cats) && cats.some((c) => String(c.id) === String(explicitCatId))) {
        initialCatId = String(explicitCatId);
      } else if (Array.isArray(cats)) {
        const subId = pData?.service_type_id || pData?.sub_category?.id;
        if (subId) {
          const match = cats.find((c) =>
            c.service_types?.some((st) => String(st.id) === String(subId))
          );
          if (match) initialCatId = String(match.id);
        }
        if (!initialCatId && Array.isArray(pData?.service_types) && pData.service_types.length > 0) {
          const sIds = pData.service_types.map((st: any) => String(st.id));
          const match = cats.find((c) =>
            c.service_types?.some((st) => sIds.includes(String(st.id)))
          );
          if (match) initialCatId = String(match.id);
        }
        if (!initialCatId && pData?.category?.name) {
          const match = cats.find((c) => c.name === pData.category.name);
          if (match) initialCatId = String(match.id);
        }
        if (!initialCatId && cats.length > 0) {
          initialCatId = String(cats[0].id);
        }
      }
      setSelectedCategoryId((prev) => prev || initialCatId);

      // Initialize accordion open states for all registered subcategories
      const initialOpen: Record<string, boolean> = {};
      if (pData?.service_type_id) {
        initialOpen[String(pData.service_type_id)] = true;
      }
      if (pData?.sub_category?.id) {
        initialOpen[String(pData.sub_category.id)] = true;
      }
      if (Array.isArray(pData?.service_types)) {
        pData.service_types.forEach((st: any) => {
          if (st?.id) initialOpen[String(st.id)] = true;
        });
      }
      setOpenAccordions(initialOpen);

      // Initialize pricing state from provider's service_pricing & offered_services
      let offeredRaw = pData?.offered_services || pData?.services || [];
      if (typeof offeredRaw === "string") {
        try {
          offeredRaw = JSON.parse(offeredRaw);
        } catch (e) {
          offeredRaw = [];
        }
      }
      const offeredList = Array.isArray(offeredRaw)
        ? offeredRaw.map((s: any) => (typeof s === "string" ? s : s.name || String(s)))
        : [];

      let savedPricing: any = pData?.service_pricing || pData?.pricing || {};
      if (typeof savedPricing === "string") {
        try {
          savedPricing = JSON.parse(savedPricing);
        } catch (e) {
          savedPricing = {};
        }
      }

      const initPricing: Record<string, ProviderServiceConfig> = {};

      if (Array.isArray(cats)) {
        cats.forEach((c) => {
          c.service_types?.forEach((st) => {
            st.services?.forEach((svc, idx) => {
              const svcKey = String(svc.id || svc.name);
              const savedConfig = savedPricing[svcKey] || savedPricing[svc.name];

              const isOffered =
                savedConfig?.offered !== undefined
                  ? Boolean(savedConfig.offered)
                  : offeredList.includes(svc.name) || offeredList.includes(svcKey);

              const priceVal =
                savedConfig?.price !== undefined && savedConfig?.price !== null
                  ? Number(savedConfig.price)
                  : (svc as any).amount != null || (svc as any).price != null
                  ? Number((svc as any).amount || (svc as any).price)
                  : 0;

              const unitVal = savedConfig?.unit || (svc as any).unit || "flat rate";
              const partialPct =
                savedConfig?.partial_payment_percentage != null
                  ? Number(savedConfig.partial_payment_percentage)
                  : 100;

              const configObj: ProviderServiceConfig = {
                price: priceVal,
                offered: isOffered,
                unit: unitVal,
                partial_payment_percentage: partialPct,
              };

              initPricing[svcKey] = configObj;
              initPricing[svc.name] = configObj;
            });
          });
        });
      }
      // Initialize custom specialties pricing
      const customRaw = pData?.custom_specialty;
      if (customRaw) {
        let customList: string[] = [];
        try {
          if (String(customRaw).startsWith("[")) customList = JSON.parse(String(customRaw));
        } catch {}
        if (!customList.length) {
          customList = String(customRaw).split(",").map((s) => s.trim()).filter(Boolean);
        }
        customList.forEach((cName) => {
          const savedConfig = savedPricing[cName];
          const isOffered = savedConfig?.offered !== undefined ? Boolean(savedConfig.offered) : true;
          const priceVal = savedConfig?.price !== undefined && savedConfig?.price !== null ? Number(savedConfig.price) : (pData?.starting_price != null ? Number(pData.starting_price) : 0);
          const unitVal = savedConfig?.unit || "flat rate";
          const partialPct = savedConfig?.partial_payment_percentage != null ? Number(savedConfig.partial_payment_percentage) : 100;
          initPricing[cName] = {
            price: priceVal,
            offered: isOffered,
            unit: unitVal,
            partial_payment_percentage: partialPct,
          };
        });
      }

      setPricingState(initPricing);
    } catch (err) {
      console.error("Failed to load provider pricing data", err);
      toast.error("Failed to load Services & Pricing data.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Selected Category & Subcategory
  const parentCategoryObj = useMemo(() => {
    if (!categories.length) return null;
    return categories.find((c) => String(c.id) === String(selectedCategoryId)) || categories[0];
  }, [categories, selectedCategoryId]);

  const selectedSubcategories = useMemo(() => {
    // All subcategory IDs associated with this provider
    const providerSubIds = new Set<string>();
    if (provider?.service_type_id != null) providerSubIds.add(String(provider.service_type_id));
    if (provider?.sub_category?.id != null) providerSubIds.add(String(provider.sub_category.id));
    if (Array.isArray(provider?.service_types)) {
      provider.service_types.forEach((st: any) => {
        if (st?.id != null) providerSubIds.add(String(st.id));
      });
    }

    // Match subcategories under the current active category
    const registered = (parentCategoryObj?.service_types || []).filter((sub) =>
      providerSubIds.has(String(sub.id))
    );

    if (registered.length > 0) {
      return registered;
    }

    // Fallback: check across all categories for provider's registered subcategory
    const allRegisteredAcrossCats: any[] = [];
    categories.forEach((cat) => {
      cat.service_types?.forEach((sub) => {
        if (providerSubIds.has(String(sub.id))) {
          allRegisteredAcrossCats.push(sub);
        }
      });
    });
    if (allRegisteredAcrossCats.length > 0) {
      return allRegisteredAcrossCats;
    }

    return parentCategoryObj?.service_types || [];
  }, [parentCategoryObj, provider, categories]);

  const getConfig = (svcKey: string, defaultPrice = 100): ProviderServiceConfig => {
    return (
      pricingState[svcKey] || {
        price: defaultPrice,
        offered: true,
        unit: "flat rate",
        partial_payment_percentage: 100,
      }
    );
  };

  const updateServiceConfig = (
    svcKey: string,
    patch: Partial<ProviderServiceConfig>,
    svcName?: string
  ) => {
    setPricingState((prev) => {
      const current = getConfig(svcKey);
      const updated = { ...current, ...patch };
      const next = { ...prev, [svcKey]: updated };
      if (svcName) {
        next[svcName] = updated;
      }
      return next;
    });
  };

  const handleSavePricing = async () => {
    try {
      setSaving(true);
      // Collect all service names where offered === true and preserve existing pricingState
      const offeredServiceNames: string[] = [];
      const servicePricingObj: Record<string, ProviderServiceConfig> = { ...pricingState };
      const errors: Record<string, string> = {};
      let hasError = false;

      selectedSubcategories.forEach((sub) => {
        const activeServices = (sub.services || []).filter((svc: any) => svc.is_active !== false);

        activeServices.forEach((svc: any) => {
          const svcKey = String(svc.id || svc.name);
          const cfg = getConfig(svcKey);
          const nameKey = svc.name || svcKey;
          const configWithMeta: ProviderServiceConfig = {
            ...cfg,
            id: svc.id,
            name: svc.name,
            service_id: svc.id,
            service_name: svc.name,
          };
          servicePricingObj[nameKey] = configWithMeta;
          servicePricingObj[svcKey] = configWithMeta;

          if (cfg.offered) {
            if (!offeredServiceNames.includes(svc.name)) {
              offeredServiceNames.push(svc.name);
            }
            if (!cfg.price || Number(cfg.price) <= 0 || isNaN(Number(cfg.price))) {
              errors[svcKey] = "Price must be greater than 0";
              errors[svc.name] = "Price must be greater than 0";
              hasError = true;
            }
            const depositPct = Number(cfg.partial_payment_percentage ?? 100);
            if (isNaN(depositPct) || depositPct < 1 || depositPct > 100) {
              errors[`${svcKey}_deposit`] = "Deposit must be between 1% and 100%";
              errors[`${svc.name}_deposit`] = "Deposit must be between 1% and 100%";
              hasError = true;
            }
          }
        });
      });

      // Validate and collect custom services
      customServiceNames.forEach((name) => {
        const cfg = getConfig(name, 100);
        const configWithMeta: ProviderServiceConfig = {
          ...cfg,
          id: name,
          name,
          service_id: name,
          service_name: name,
        };
        servicePricingObj[name] = configWithMeta;

        if (cfg.offered) {
          if (!offeredServiceNames.includes(name)) {
            offeredServiceNames.push(name);
          }
          if (!cfg.price || Number(cfg.price) <= 0 || isNaN(Number(cfg.price))) {
            errors[name] = "Price must be greater than 0";
            hasError = true;
          }
          const depositPct = Number(cfg.partial_payment_percentage ?? 100);
          if (isNaN(depositPct) || depositPct < 1 || depositPct > 100) {
            errors[`${name}_deposit`] = "Deposit must be between 1% and 100%";
            hasError = true;
          }
        }
      });

      // Preserve previously offered services from other categories in pricingState
      Object.entries(servicePricingObj).forEach(([k, cfg]) => {
        if (cfg.offered && !offeredServiceNames.includes(k) && isNaN(Number(k))) {
          offeredServiceNames.push(k);
        }
      });

      if (hasError) {
        setPriceErrors(errors);
        toast.error("Price must be greater than 0 for all provided services.");
        return;
      }

      await providerApi.updateMyMarketplaceProfile({
        offered_services: offeredServiceNames,
        services: offeredServiceNames,
        service_pricing: servicePricingObj,
      });

      setPriceErrors({});
      toast.success("Services & Pricing saved successfully!");
      providerCompletionStore.refresh();
    } catch (err) {
      console.error("Failed to save pricing", err);
      toast.error("Failed to save Services & Pricing.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24">
        <Loader2 size={36} className="animate-spin text-primary mb-3" />
        <p className="text-sm text-muted-foreground">Loading Services &amp; Pricing...</p>
      </div>
    );
  }

  const parentName = parentCategoryObj?.name || provider?.category?.name || "Home Services";
  const selectedSubName = selectedSubcategories[0]?.name || "Service Area";

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <PageHeader
        title="Services & Pricing"
        subtitle="Manage rates for your selected service category and areas."
        action={
          <Button onClick={handleSavePricing} disabled={saving} className="gap-2 shadow-sm">
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save Changes
          </Button>
        }
      />

      {/* Registered Subcategory Banner */}
      <div className="rounded-2xl border border-primary/20 bg-primary-soft/40 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <span className="rounded-full bg-primary/10 text-primary font-bold text-xs px-3 py-1.5">
          {selectedSubcategories.length} {selectedSubcategories.length === 1 ? "Registered Subcategory" : "Registered Subcategories"}
          {selectedSubcategories.length === 1 && ` (${selectedSubcategories[0]?.name})`}
        </span>
      </div>

      {/* Provider Custom Services & Added Specialties Section */}
      {customServiceNames.length > 0 && (
        <Card className="shadow-card border-accent/40 overflow-hidden">
          <CardHeader className="bg-accent-soft/30 border-b border-accent/20 py-4 px-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <CardTitle className="text-base font-bold text-foreground flex items-center gap-2">
                  <Sparkles size={18} className="text-accent" />
                  Custom Services &amp; Added Specialties
                </CardTitle>
                <span className="text-xs font-semibold rounded-full bg-accent text-accent-foreground px-2.5 py-0.5">
                  {customServiceNames.length} Custom Added
                </span>
              </div>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Set the price, billing rate, and deposit requirements for your custom-added trade specialties.
            </p>
          </CardHeader>

          <CardContent className="p-0 divide-y divide-border">
            {customServiceNames.map((svcName, idx) => {
              const config = getConfig(svcName, (idx + 1) * 75);
              return (
                <div
                  key={svcName}
                  className={`p-4 sm:p-5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    config.offered ? "bg-card" : "bg-muted/20 opacity-75"
                  }`}
                >
                  <div className="space-y-1 min-w-0 max-w-md">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-foreground">
                        {svcName}
                      </span>
                      <span className="inline-flex items-center rounded-md bg-accent-soft px-2 py-0.5 text-[10px] font-bold text-accent-soft-foreground border border-accent/30">
                        Custom Specialty
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Custom trade service offered directly by your business.
                    </p>
                  </div>

                  <div className="flex items-center gap-4 shrink-0 flex-wrap sm:flex-nowrap">
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={config.offered}
                        onCheckedChange={(checked) => {
                          const currentPrice = config.price;
                          const newPrice = checked && currentPrice <= 0 ? 75 : currentPrice;
                          updateServiceConfig(svcName, { offered: checked, price: newPrice });
                          if (priceErrors[svcName]) {
                            setPriceErrors((prev) => {
                              const next = { ...prev };
                              delete next[svcName];
                              return next;
                            });
                          }
                        }}
                        aria-label={`Toggle ${svcName}`}
                      />
                      <span className="text-xs font-medium text-muted-foreground w-14">
                        {config.offered ? "Offered" : "Hidden"}
                      </span>
                    </div>

                    {config.offered && (
                      <div className="flex flex-col items-end gap-1">
                        <div className="flex items-center gap-2 flex-nowrap">
                        {/* Price Input */}
                        <div className="w-28">
                          <div className="relative">
                            <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground font-semibold">
                              $
                            </span>
                            <Input
                              type="number"
                              min={1}
                              step="any"
                              value={config.price || ""}
                              onChange={(e) => {
                                const val = parseFloat(e.target.value) || 0;
                                updateServiceConfig(svcName, { price: val });
                                if (val > 0 && priceErrors[svcName]) {
                                  setPriceErrors((prev) => {
                                    const next = { ...prev };
                                    delete next[svcName];
                                    return next;
                                  });
                                }
                              }}
                              placeholder="Price"
                              className={`h-9 pl-6 pr-2 text-xs font-semibold ${
                                priceErrors[svcName] ? "border-destructive focus-visible:ring-destructive" : ""
                              }`}
                            />
                          </div>
                          {priceErrors[svcName] && (
                            <p className="text-[10px] text-destructive mt-0.5">{priceErrors[svcName]}</p>
                          )}
                        </div>

                        {/* Unit Select */}
                        <div className="w-28">
                          <Select
                            value={config.unit || "flat rate"}
                            onValueChange={(val) => updateServiceConfig(svcName, { unit: val })}
                          >
                            <SelectTrigger className="h-9 text-xs">
                              <SelectValue placeholder="Unit" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="flat rate">Flat Rate</SelectItem>
                              <SelectItem value="hourly">Hourly</SelectItem>
                              <SelectItem value="per sq ft">Per Sq Ft</SelectItem>
                              <SelectItem value="per item">Per Item</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>

                        {/* Deposit % */}
                        <div className="flex items-center gap-1.5">
                          <div className="relative w-20">
                            <Input
                              type="text"
                              inputMode="numeric"
                              value={config.partial_payment_percentage ?? 100}
                              onChange={(e) => {
                                const cleanVal = e.target.value.replace(/\D/g, "");
                                if (cleanVal === "") {
                                  updateServiceConfig(svcName, { partial_payment_percentage: "" as any });
                                  return;
                                }
                                let num = parseInt(cleanVal, 10);
                                if (num > 100) num = 100;
                                updateServiceConfig(svcName, { partial_payment_percentage: num });
                                if (priceErrors[`${svcName}_deposit`]) {
                                  setPriceErrors((prev) => {
                                    const next = { ...prev };
                                    delete next[`${svcName}_deposit`];
                                    return next;
                                  });
                                }
                              }}
                              onBlur={(e) => {
                                const cleanVal = e.target.value.replace(/\D/g, "");
                                let num = parseInt(cleanVal, 10);
                                if (isNaN(num) || num < 1) num = 100;
                                if (num > 100) num = 100;
                                updateServiceConfig(svcName, { partial_payment_percentage: num });
                              }}
                              className={cn(
                                "pr-6 h-9 text-xs font-semibold text-right",
                                priceErrors[`${svcName}_deposit`] &&
                                  "border-destructive focus-visible:ring-destructive ring-1 ring-destructive"
                              )}
                            />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground pointer-events-none">
                              %
                            </span>
                          </div>
                          <span className="text-xs text-muted-foreground font-medium whitespace-nowrap">
                            {Number(config.partial_payment_percentage || 100) >= 100 ? "Full Pay" : "Deposit"}
                          </span>
                        </div>
                        </div>
                        {Number(config.partial_payment_percentage || 100) < 100 && Number(config.price || 0) > 0 && (
                          <p className="text-[11px] font-medium text-primary">
                            Deposit: ${((Number(config.price) * Number(config.partial_payment_percentage)) / 100).toFixed(2)} upfront • ${(Number(config.price) - (Number(config.price) * Number(config.partial_payment_percentage)) / 100).toFixed(2)} balance due on completion
                          </p>
                        )}
                        {priceErrors[`${svcName}_deposit`] && (
                          <p className="text-[10px] font-semibold text-destructive">
                            {priceErrors[`${svcName}_deposit`]}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Accordion Subcategories List */}
      <div className="space-y-6">
        {selectedSubcategories.length === 0 ? (
          <Card className="p-10 text-center space-y-2 border-dashed">
            <p className="text-base font-bold text-foreground">No subcategories found in this category.</p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto">
              Please choose another service category from the dropdown above.
            </p>
          </Card>
        ) : (
          selectedSubcategories.map((sub) => {
          const isOpen = openAccordions[String(sub.id)] ?? true;
          const serviceItems = (sub.services || []).filter((svc: any) => svc.is_active !== false);
          return (
            <Card key={sub.id} className="shadow-card overflow-hidden transition-all">
              {/* Accordion Header */}
              <CardHeader
                onClick={() => toggleAccordion(String(sub.id))}
                className="bg-card hover:bg-muted/30 border-b border-border cursor-pointer select-none py-4 px-5 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <CardTitle className="text-base font-bold text-foreground">
                      {sub.name}
                    </CardTitle>
                    <span className="text-xs font-semibold rounded-full bg-secondary px-2.5 py-0.5 text-foreground">
                      {serviceItems.length} active service{serviceItems.length === 1 ? "" : "s"}
                    </span>
                  </div>
                  <Button variant="ghost" size="icon" className="size-8">
                    {isOpen ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </Button>
                </div>
              </CardHeader>

              {/* Accordion Content with Fixed Height & Vertical Internal Scroll */}
              {isOpen && (
                <CardContent className="p-0">
                  <div className="max-h-[360px] overflow-y-auto divide-y divide-border pr-1">
                    {serviceItems.length === 0 ? (
                      <div className="py-10 px-6 text-center space-y-2">
                        <p className="text-sm font-semibold text-foreground">
                          No services added yet under {sub.name}
                        </p>
                        <p className="text-xs text-muted-foreground max-w-md mx-auto">
                          Services added dynamically by administrators in the Admin Panel will appear here for you to set pricing and availability.
                        </p>
                      </div>
                    ) : (
                      serviceItems.map((svc, idx) => {
                        const svcKey = String(svc.id || svc.name);
                        const config = getConfig(svcKey, (idx + 1) * 50);
                        return (
                          <div
                            key={svc.id || idx}
                            className={`p-4 sm:p-5 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                              config.offered ? "bg-card" : "bg-muted/20 opacity-75"
                            }`}
                          >
                            {/* Service Title & Details */}
                            <div className="space-y-1 min-w-0 max-w-md">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-sm text-foreground">
                                  {svc.name}
                                </span>
                                <StatusPill status={svc.is_active !== false ? "Active" : "Inactive"} />
                              </div>
                              <p className="text-xs text-muted-foreground line-clamp-2">
                                {(svc.description as string) || "Platform service available for provider pricing."}
                              </p>
                            </div>

                            {/* Service Controls: Offered Toggle & Price Input */}
                            <div className="flex items-center gap-4 shrink-0 flex-wrap sm:flex-nowrap">
                              <div className="flex items-center gap-2">
                                <Switch
                                  checked={config.offered}
                                  onCheckedChange={(checked) => {
                                    const currentPrice = config.price;
                                    const newPrice = checked && currentPrice <= 0 ? 50 : currentPrice;
                                    updateServiceConfig(svcKey, { offered: checked, price: newPrice }, svc.name);
                                    if (priceErrors[svcKey] || priceErrors[svc.name]) {
                                      setPriceErrors((prev) => {
                                        const next = { ...prev };
                                        delete next[svcKey];
                                        delete next[svc.name];
                                        return next;
                                      });
                                    }
                                  }}
                                  aria-label={`Toggle ${svc.name}`}
                                />
                                <span className="text-xs font-medium text-muted-foreground">
                                  {config.offered ? "Provided" : "Not Provided"}
                                </span>
                              </div>

                              {config.offered && (
                                <div className="flex flex-col items-end gap-1">
                                  <div className="flex items-center gap-2">
                                    <div className="relative w-28">
                                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground">
                                        $
                                      </span>
                                      <Input
                                        type="number"
                                        min="1"
                                        step="5"
                                        value={config.price === 0 ? "" : config.price}
                                        onChange={(e) => {
                                          const valStr = e.target.value;
                                          const parsed = parseFloat(valStr);
                                          const newPrice = isNaN(parsed) ? 0 : parsed;
                                          updateServiceConfig(svcKey, { price: newPrice }, svc.name);
                                          if (newPrice > 0) {
                                            setPriceErrors((prev) => {
                                              const next = { ...prev };
                                              delete next[svcKey];
                                              delete next[svc.name];
                                              return next;
                                            });
                                          } else {
                                            setPriceErrors((prev) => ({
                                              ...prev,
                                              [svcKey]: "Price must be greater than $0",
                                              [svc.name]: "Price must be greater than $0",
                                            }));
                                          }
                                        }}
                                        className={cn(
                                          "pl-7 h-9 text-xs font-bold",
                                          (priceErrors[svcKey] || priceErrors[svc.name]) &&
                                            "border-destructive focus-visible:ring-destructive ring-1 ring-destructive"
                                        )}
                                      />
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs text-muted-foreground font-medium">/</span>
                                      <Select
                                        value={config.unit || "flat rate"}
                                        onValueChange={(val) =>
                                          updateServiceConfig(svcKey, { unit: val }, svc.name)
                                        }
                                      >
                                        <SelectTrigger className="h-9 w-28 text-xs font-semibold">
                                          <SelectValue placeholder="Unit" />
                                        </SelectTrigger>
                                        <SelectContent>
                                          <SelectItem value="flat rate">flat rate</SelectItem>
                                          <SelectItem value="per job">per job</SelectItem>
                                          <SelectItem value="per hour">per hour</SelectItem>
                                          <SelectItem value="per sq ft">per sq ft</SelectItem>
                                        </SelectContent>
                                      </Select>
                                    </div>
                                    <div className="flex items-center gap-1.5">
                                      <span className="text-xs text-muted-foreground font-medium">•</span>
                                      <div className="relative w-24">
                                        <Input
                                          type="text"
                                          inputMode="numeric"
                                          placeholder="100"
                                          value={config.partial_payment_percentage != null ? String(config.partial_payment_percentage) : "100"}
                                          onChange={(e) => {
                                            // Only allow numeric digits, reject any character, symbol or space
                                            const cleanVal = e.target.value.replace(/\D/g, "");
                                            if (cleanVal === "") {
                                              updateServiceConfig(
                                                svcKey,
                                                { partial_payment_percentage: "" as any },
                                                svc.name
                                              );
                                              return;
                                            }
                                            let num = parseInt(cleanVal, 10);
                                            if (num > 100) num = 100;
                                            updateServiceConfig(
                                              svcKey,
                                              { partial_payment_percentage: num },
                                              svc.name
                                            );
                                          }}
                                          onBlur={(e) => {
                                            const cleanVal = e.target.value.replace(/\D/g, "");
                                            let num = parseInt(cleanVal, 10);
                                            if (isNaN(num) || num < 1) num = 100;
                                            if (num > 100) num = 100;
                                            updateServiceConfig(
                                              svcKey,
                                              { partial_payment_percentage: num },
                                              svc.name
                                            );
                                          }}
                                          className={cn(
                                            "pr-6 h-9 text-xs font-semibold text-right",
                                            (priceErrors[`${svcKey}_deposit`] || priceErrors[`${svc.name}_deposit`]) &&
                                              "border-destructive focus-visible:ring-destructive ring-1 ring-destructive"
                                          )}
                                        />
                                        <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-bold text-muted-foreground pointer-events-none">
                                          %
                                        </span>
                                      </div>
                                      <span className="text-xs text-muted-foreground font-medium whitespace-nowrap">
                                        {Number(config.partial_payment_percentage || 100) >= 100 ? "Full Pay" : "Deposit"}
                                      </span>
                                    </div>
                                  </div>
                                  {Number(config.partial_payment_percentage || 100) < 100 && Number(config.price || 0) > 0 && (
                                    <p className="text-[11px] font-medium text-primary mt-0.5">
                                      Deposit: ${((Number(config.price) * Number(config.partial_payment_percentage)) / 100).toFixed(2)} upfront • ${(Number(config.price) - (Number(config.price) * Number(config.partial_payment_percentage)) / 100).toFixed(2)} balance due on completion
                                    </p>
                                  )}
                                  {(priceErrors[svcKey] || priceErrors[svc.name]) && (
                                    <p className="text-[10px] font-semibold text-destructive mt-0.5">
                                      {priceErrors[svcKey] || priceErrors[svc.name]}
                                    </p>
                                  )}
                                  {(priceErrors[`${svcKey}_deposit`] || priceErrors[`${svc.name}_deposit`]) && (
                                    <p className="text-[10px] font-semibold text-destructive mt-0.5">
                                      {priceErrors[`${svcKey}_deposit`] || priceErrors[`${svc.name}_deposit`]}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </CardContent>
              )}
            </Card>
          );
        })
      )}

        {/* Bottom Save Action */}
        <div className="flex justify-end pt-4">
          <Button onClick={handleSavePricing} disabled={saving} size="lg" className="gap-2 shadow-sm">
            {saving ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save Services &amp; Pricing
          </Button>
        </div>
      </div>
    </div>
  );
}
