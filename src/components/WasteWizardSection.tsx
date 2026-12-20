'use client';

import React, { useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  RotateCcw,
  Copy,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react';
import {
  FileUploadZone,
  ManagedUploadItem,
} from '@/components/FileUploadZone';

export interface PreselectedProductTrigger {
  product: string;
  seq: number;
}

interface WasteWizardSectionProps {
  preselected?: PreselectedProductTrigger | null;
}

const DRAFT_STORAGE_KEY = 'ww_wizard_draft_v1';

const MATERIAL_OPTIONS = [
  {
    id: 'Plastic bottles',
    label: 'Plastic Bottles',
    note: 'Clear or tinted PET beverage & water bottles',
    image: '/images/real/waste-bottles.jpg',
  },
  {
    id: 'Plastic containers',
    label: 'Bottle Caps & Containers',
    note: 'HDPE/PP tubs, lids, cosmetic jars & caps',
    image: '/images/real/waste-caps.jpg',
  },
  {
    id: 'Plastic packaging',
    label: 'Sorted Plastic Packaging',
    note: 'Clean rigid trays, sleeves & colourful wrappers',
    image: '/images/real/waste-sorted.jpg',
  },
  {
    id: 'Aluminium cans',
    label: 'Aluminium Cans',
    note: 'Beverage cans for brushed metallic inlays & cores',
    image: '/images/real/waste-cans.jpg',
  },
  {
    id: 'Old denim & textiles',
    label: 'Old Denim & Textiles',
    note: 'Worn jeans, cotton fabric & reclaimed weaves',
    image: '/images/real/waste-denim.jpg',
  },
  {
    id: 'Other reusable materials',
    label: 'Other Reusable Materials',
    note: 'Broken accessories or describe your material below',
    image: '/images/real/waste-sorted.jpg',
  },
];

const PRODUCT_OPTIONS = [
  { id: 'Keychain', label: 'Keychain', image: '/images/real/product-keychain.jpg' },
  { id: 'Earrings', label: 'Earrings', image: '/images/real/product-earrings.jpg' },
  { id: 'Ring', label: 'Ring', image: '/images/real/product-ring.jpg' },
  { id: 'Bangles', label: 'Bangles', image: '/images/real/product-bangle.jpg' },
  { id: 'Planter', label: 'Vase / Planter', image: '/images/real/product-vase.jpg' },
  { id: 'Necklace / pendant', label: 'Necklace / Pendant', image: null },
  { id: 'Decorative item', label: 'Decorative Item', image: null },
  { id: 'Nameplate', label: 'Nameplate', image: null },
  { id: 'Something else', label: 'Something Else', image: null },
];

const COLOUR_SWATCHES = [
  { name: 'Deep Ocean Teal', hex: '#0E4456' },
  { name: 'Champagne Gold', hex: '#C29B52' },
  { name: 'Warm Travertine Ivory', hex: '#EAE2D3' },
  { name: 'Marbled Teal & Gold', hex: '#14586D' },
  { name: 'Abyssal Charcoal', hex: '#111A1E' },
];

const DESIGN_STYLES = [
  'Marbled Atelier',
  'Minimalist Architectural',
  'Leaf-Veined Organic',
  'Raw Terrazzo Speckle',
];

const PATTERNS = ['Organic Vein', 'Fluted Ridge', 'Smooth Satin', 'Hammered Edge'];

const SIZING_BY_PRODUCT: Record<string, { label: string; options: string[] }> = {
  Ring: {
    label: 'Ring Size',
    options: ['US 5', 'US 6', 'US 7', 'US 8', 'US 9', 'US 10', 'US 11', 'Custom measurement'],
  },
  Bangles: {
    label: 'Wrist / Bangle Size',
    options: ['2.2 (Small)', '2.4 (Medium)', '2.6 (Large)', '2.8 (XL)', 'Open Adjustable Cuff'],
  },
  Earrings: {
    label: 'Drop Length',
    options: ['Petite Stud', 'Mid Drop (~3 cm)', 'Statement Drop (~5 cm)'],
  },
  Keychain: {
    label: 'Fob Scale',
    options: ['Compact (~4 cm)', 'Standard (~5.5 cm)', 'Statement (~7 cm)'],
  },
  Planter: {
    label: 'Vessel Height',
    options: ['Small (~10 cm)', 'Medium (~15 cm)', 'Custom dimensions'],
  },
};

const CONDITIONAL_DETAIL_BY_PRODUCT: Record<
  string,
  { label: string; options: string[] }
> = {
  Ring: {
    label: 'Band Profile',
    options: ['4mm Slim Band', '6mm Flat Band', 'Sculpted Signet Plateau'],
  },
  Bangles: {
    label: 'Cuff Width',
    options: ['Narrow (8mm)', 'Medium (14mm)', 'Architectural Wide (22mm)'],
  },
  Earrings: {
    label: 'Hook / Hardware Metal',
    options: ['Hypoallergenic Brass', 'Gold-toned Finish', 'Silver-toned Finish'],
  },
  Keychain: {
    label: 'Clasp Finish',
    options: ['Brushed Brass', 'Antique Gold', 'Matte Steel'],
  },
  Planter: {
    label: 'Surface Finish',
    options: ['Matte Mineral', 'Satin Seal', 'Raw Speckle'],
  },
};

const STEP_TITLES = [
  'Material',
  'Product',
  'Customize',
  'Upload',
  'Details',
  'Review',
];

function createDraftId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return `wwd_${crypto.randomUUID()}`;
  }
  return `wwd_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function WasteWizardSection({ preselected }: WasteWizardSectionProps) {
  const [step, setStep] = useState(1);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>('');

  // Step 1
  const [materials, setMaterials] = useState<string[]>(['Plastic bottles']);
  const [customMaterial, setCustomMaterial] = useState('');

  // Step 2
  const [productType, setProductType] = useState('Keychain');
  const [lastTriggerSeq, setLastTriggerSeq] = useState<number>(0);

  if (preselected && preselected.seq !== lastTriggerSeq) {
    setLastTriggerSeq(preselected.seq);
    if (PRODUCT_OPTIONS.some((p) => p.id === preselected.product)) {
      setProductType(preselected.product);
      setStep(1);
    }
  }

  // Step 3
  const [colourPreference, setColourPreference] = useState('Deep Ocean Teal');
  const [colourHex, setColourHex] = useState('#0E4456');
  const [designStyle, setDesignStyle] = useState('Marbled Atelier');
  const [pattern, setPattern] = useState('Organic Vein');
  const [size, setSize] = useState('Standard');
  const [conditionalDetail, setConditionalDetail] = useState('');
  const [personalText, setPersonalText] = useState('');
  const [logoItems, setLogoItems] = useState<ManagedUploadItem[]>([]);
  const [referenceItems, setReferenceItems] = useState<ManagedUploadItem[]>([]);
  const [specialInstructions, setSpecialInstructions] = useState('');

  // Step 4 — Private storage uploads
  const [materialItems, setMaterialItems] = useState<ManagedUploadItem[]>([]);

  // Step 5 (NEVER persisted in localStorage!)
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [preferredContact, setPreferredContact] = useState<
    'WhatsApp' | 'Email' | 'Phone'
  >('WhatsApp');

  // Submission State
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedRef, setSubmittedRef] = useState<string | null>(null);
  const [trackingToken, setTrackingToken] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);

  // Hydrate ONLY non-sensitive design draft from localStorage
  useEffect(() => {
    const id = setTimeout(() => {
      try {
        const raw = localStorage.getItem(DRAFT_STORAGE_KEY);
        if (raw) {
          const d = JSON.parse(raw);
          if (Array.isArray(d.materials)) setMaterials(d.materials);
          if (typeof d.customMaterial === 'string') setCustomMaterial(d.customMaterial);
          if (typeof d.productType === 'string') setProductType(d.productType);
          if (typeof d.colourPreference === 'string') setColourPreference(d.colourPreference);
          if (typeof d.colourHex === 'string') setColourHex(d.colourHex);
          if (typeof d.designStyle === 'string') setDesignStyle(d.designStyle);
          if (typeof d.pattern === 'string') setPattern(d.pattern);
          if (typeof d.size === 'string') setSize(d.size);
          if (typeof d.conditionalDetail === 'string') setConditionalDetail(d.conditionalDetail);
          if (typeof d.personalText === 'string') setPersonalText(d.personalText);
          if (typeof d.specialInstructions === 'string') setSpecialInstructions(d.specialInstructions);
          if (typeof d.idempotencyKey === 'string' && d.idempotencyKey) {
            setIdempotencyKey(d.idempotencyKey);
          } else {
            setIdempotencyKey(createDraftId());
          }
        } else {
          setIdempotencyKey(createDraftId());
        }
      } catch {
        setIdempotencyKey(createDraftId());
      }
    }, 0);
    return () => clearTimeout(id);
  }, []);

  // Auto-save ONLY non-sensitive design choices (zero PII, zero private files)
  useEffect(() => {
    if (submittedRef || !idempotencyKey) return;
    const id = setTimeout(() => {
      try {
        const draft = {
          materials,
          customMaterial,
          productType,
          colourPreference,
          colourHex,
          designStyle,
          pattern,
          size,
          conditionalDetail,
          personalText,
          specialInstructions,
          idempotencyKey,
        };
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
        setDraftSavedAt(
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        );
      } catch {
        // Ignore storage quota errors
      }
    }, 150);
    return () => clearTimeout(id);
  }, [
    submittedRef,
    idempotencyKey,
    materials,
    customMaterial,
    productType,
    colourPreference,
    colourHex,
    designStyle,
    pattern,
    size,
    conditionalDetail,
    personalText,
    specialInstructions,
  ]);

  // Derived verified upload counts
  const verifiedMaterialPaths = materialItems
    .filter((i) => i.status === 'verified' && i.storagePath)
    .map((i) => i.storagePath!);
  const verifiedRefPaths = referenceItems
    .filter((i) => i.status === 'verified' && i.storagePath)
    .map((i) => i.storagePath!);
  const verifiedLogoItem = logoItems.find(
    (i) => i.status === 'verified' && i.storagePath
  );
  const totalVerifiedUploads =
    verifiedMaterialPaths.length +
    verifiedRefPaths.length +
    (verifiedLogoItem ? 1 : 0);
  const uploadingFiles = [...materialItems, ...referenceItems, ...logoItems].some(
    (i) => i.status === 'uploading'
  );

  const sizeConfig = SIZING_BY_PRODUCT[productType] || {
    label: 'Size / Scale',
    options: ['Petite / Delicate', 'Standard', 'Statement / Bold', 'Custom Fit'],
  };
  const conditionalConfig = CONDITIONAL_DETAIL_BY_PRODUCT[productType] || null;

  const toggleMaterial = (mat: string) => {
    setErrorMsg(null);
    setMaterials((prev) =>
      prev.includes(mat) ? prev.filter((m) => m !== mat) : [...prev, mat]
    );
  };

  const handleSelectProduct = (prodId: string) => {
    setProductType(prodId);
    const nextSizeCfg = SIZING_BY_PRODUCT[prodId];
    setSize(nextSizeCfg ? nextSizeCfg.options[1] || nextSizeCfg.options[0] : 'Standard');
    const nextCondCfg = CONDITIONAL_DETAIL_BY_PRODUCT[prodId];
    setConditionalDetail(nextCondCfg ? nextCondCfg.options[0] : '');
  };

  const validateCurrentStep = (): boolean => {
    setErrorMsg(null);
    if (step === 1) {
      if (materials.length === 0 && !customMaterial.trim()) {
        setErrorMsg('Please select at least one material or describe your own.');
        return false;
      }
      if (
        materials.includes('Other reusable materials') &&
        !customMaterial.trim()
      ) {
        setErrorMsg('Please describe your other reusable material.');
        return false;
      }
    }
    if (step === 2 && !productType) {
      setErrorMsg('Please choose what you would like to create.');
      return false;
    }
    if (step === 5) {
      if (!fullName.trim()) {
        setErrorMsg('Please enter your full name.');
        return false;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setErrorMsg('Please enter a valid email address.');
        return false;
      }
      if (phone.trim().length < 7) {
        setErrorMsg('Please enter a valid phone or WhatsApp number.');
        return false;
      }
      if (!city.trim()) {
        setErrorMsg('Please enter your city.');
        return false;
      }
    }
    return true;
  };

  const nextStep = () => {
    if (!validateCurrentStep()) return;
    setStep((s) => Math.min(6, s + 1));
  };

  const prevStep = () => {
    setErrorMsg(null);
    setStep((s) => Math.max(1, s - 1));
  };

  const handleSubmit = async () => {
    if (submitting) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const combinedInstructions = [
        conditionalDetail ? `${conditionalConfig?.label || 'Detail'}: ${conditionalDetail}` : '',
        specialInstructions.trim(),
      ]
        .filter(Boolean)
        .join(' | ');

      const payload = {
        materials,
        customMaterial: customMaterial.trim(),
        productType,
        idempotencyKey: idempotencyKey || createDraftId(),
        customization: {
          colourPreference,
          colourHex,
          designStyle,
          pattern,
          size,
          personalText: personalText.trim(),
          logoPath: verifiedLogoItem?.storagePath,
          logoName: verifiedLogoItem?.name,
          specialInstructions: combinedInstructions,
        },
        uploadedImagePaths: verifiedMaterialPaths,
        referenceImagePaths: verifiedRefPaths,
        customer: {
          fullName: fullName.trim(),
          email: email.trim(),
          phone: phone.trim(),
          city: city.trim(),
          deliveryAddress: deliveryAddress.trim(),
          preferredContact,
        },
      };

      const res = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Submission failed. Your values are preserved.');
      }

      setSubmittedRef(data.referenceNumber);
      setTrackingToken(data.trackingToken || null);
      try {
        localStorage.removeItem(DRAFT_STORAGE_KEY);
      } catch {
        // ignore
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not submit request. Your entered values are preserved—please retry.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const resetWizard = () => {
    setSubmittedRef(null);
    setTrackingToken(null);
    setStep(1);
    setMaterialItems([]);
    setReferenceItems([]);
    setLogoItems([]);
    setPersonalText('');
    setSpecialInstructions('');
    setConditionalDetail('');
    setErrorMsg(null);
    setIdempotencyKey(createDraftId());
    try {
      localStorage.removeItem(DRAFT_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const copyTrackingCode = async () => {
    if (!trackingToken) return;
    try {
      await navigator.clipboard.writeText(trackingToken);
      setCopiedToken(true);
      setTimeout(() => setCopiedToken(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const materialSummaryText = [...materials, customMaterial.trim()]
    .filter(Boolean)
    .join(', ');

  return (
    <section
      id="create"
      className="py-20 lg:py-28 bg-travertine/55 text-ink border-b border-gold/25"
    >
      <div className="mx-auto max-w-7xl px-5 sm:px-6 lg:px-10">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
          <div className="max-w-3xl space-y-3">
            <p className="font-mono text-[11px] uppercase tracking-[0.26em] text-gold-dark">
              Custom Commission Studio
            </p>
            <h2 className="font-serif text-4xl sm:text-5xl text-teal-abyss leading-[1.06]">
              YOUR WASTE.{' '}
              <span className="italic text-gold-dark font-normal">
                YOUR DESIGN.
              </span>
            </h2>
            <p className="text-slate text-base leading-relaxed">
              Request-based bespoke craftsmanship. No payment is collected now—we
              review your material suitability and send a tailored quotation first.
            </p>
          </div>
          {!submittedRef && draftSavedAt && (
            <div className="flex items-center gap-3 text-[11px] font-mono text-slate">
              <span>Design draft saved ({draftSavedAt})</span>
              <button
                type="button"
                onClick={resetWizard}
                className="underline hover:text-teal-deep"
              >
                Clear Draft
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Main Active Form */}
          <div className="lg:col-span-8 border border-teal-deep/20 bg-cream">
            {!submittedRef && (
              <div className="border-b border-teal-deep/15 px-5 sm:px-8 py-4 bg-ivory flex flex-wrap items-center justify-between gap-4">
                <nav
                  aria-label="Customization steps"
                  className="flex flex-wrap items-center gap-2 sm:gap-3"
                >
                  {STEP_TITLES.map((label, idx) => {
                    const num = idx + 1;
                    const active = step === num;
                    const done = step > num;
                    return (
                      <button
                        key={label}
                        type="button"
                        onClick={() => {
                          if (num <= step) setStep(num);
                        }}
                        disabled={num > step}
                        aria-current={active ? 'step' : undefined}
                        className={`flex items-center gap-1.5 text-[11px] uppercase tracking-[0.16em] ${
                          active
                            ? 'text-teal-deep font-semibold'
                            : done
                            ? 'text-gold-dark cursor-pointer'
                            : 'text-slate/55 cursor-not-allowed'
                        }`}
                      >
                        <span
                          className={`w-6 h-6 flex items-center justify-center border font-mono text-[10px] ${
                            active
                              ? 'bg-teal-deep text-ivory border-teal-deep'
                              : done
                              ? 'bg-gold/20 border-gold text-gold-dark'
                              : 'border-teal-deep/20 text-slate/60'
                          }`}
                        >
                          {done ? <Check className="w-3 h-3" /> : `0${num}`}
                        </span>
                        <span className="hidden sm:inline">{label}</span>
                      </button>
                    );
                  })}
                </nav>
                <span className="font-mono text-[11px] uppercase tracking-[0.18em] text-slate">
                  Step 0{step} / 06
                </span>
              </div>
            )}

            <div className="p-5 sm:p-8 lg:p-10">
              {submittedRef ? (
                <div className="max-w-xl mx-auto text-center space-y-6 py-4">
                  <div className="w-12 h-12 mx-auto border border-gold bg-teal-deep text-gold-light flex items-center justify-center">
                    <CheckCircle2 className="w-6 h-6" />
                  </div>
                  <p className="font-mono text-[11px] uppercase tracking-[0.22em] text-gold-dark">
                    Request Submitted Successfully
                  </p>
                  <h3 className="font-serif text-3xl sm:text-4xl text-teal-abyss">
                    Thank you, {fullName}.
                  </h3>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left">
                    <div className="border border-gold/50 bg-ivory p-4">
                      <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-slate">
                        Order Reference
                      </p>
                      <p className="font-mono text-lg font-bold text-teal-deep mt-1">
                        {submittedRef}
                      </p>
                    </div>

                    {trackingToken && (
                      <div className="border border-teal-deep/30 bg-ivory p-4">
                        <div className="flex items-center justify-between">
                          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-gold-dark">
                            Private Tracking Code
                          </p>
                          <button
                            type="button"
                            onClick={copyTrackingCode}
                            className="inline-flex items-center gap-1 font-mono text-[10px] text-teal-deep hover:text-gold-dark"
                          >
                            <Copy className="w-3 h-3" />
                            {copiedToken ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <p className="font-mono text-xs font-bold text-teal-abyss mt-1.5 break-all">
                          {trackingToken}
                        </p>
                      </div>
                    )}
                  </div>

                  <p className="text-xs text-slate flex items-center justify-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-teal-deep shrink-0" />
                    Save your private tracking code—it is shown only once for your
                    privacy.
                  </p>

                  <p className="text-sm text-slate leading-relaxed">
                    Our studio team will inspect your material details and reach
                    out via{' '}
                    <strong className="text-teal-deep">{preferredContact}</strong>{' '}
                    with feasibility, a custom quotation, and next steps. No
                    timeline or price is locked until approved by you.
                  </p>

                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <Link
                      href={
                        trackingToken
                          ? `/track?ref=${encodeURIComponent(
                              submittedRef
                            )}&token=${encodeURIComponent(trackingToken)}`
                          : `/track?ref=${encodeURIComponent(submittedRef)}`
                      }
                      className="inline-flex items-center gap-2 bg-teal-deep text-ivory px-6 py-3 text-xs uppercase tracking-[0.2em] font-semibold hover:bg-gold hover:text-teal-abyss transition-colors"
                    >
                      Track This Request
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={resetWizard}
                      className="border border-teal-deep px-6 py-3 text-xs uppercase tracking-[0.2em] text-teal-deep hover:bg-teal-deep hover:text-ivory transition-colors"
                    >
                      Start Another Request
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-8">
                  {/* STEP 1 — Visual Material Selection Cards */}
                  {step === 1 && (
                    <div className="space-y-6">
                      <div>
                        <h3 className="font-serif text-3xl text-teal-abyss">
                          What Material Do You Have?
                        </h3>
                        <p className="text-sm text-slate mt-1">
                          Select one or more discarded materials to transform.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {MATERIAL_OPTIONS.map((item) => {
                          const selected = materials.includes(item.id);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => toggleMaterial(item.id)}
                              className={`text-left border overflow-hidden transition-colors flex flex-col ${
                                selected
                                  ? 'border-teal-deep bg-teal-deep text-ivory ring-1 ring-gold'
                                  : 'border-teal-deep/20 bg-ivory hover:border-teal-deep'
                              }`}
                            >
                              <div className="relative h-28 w-full bg-travertine">
                                <Image
                                  src={item.image}
                                  alt={item.label}
                                  fill
                                  sizes="(max-width: 640px) 100vw, 240px"
                                  className="object-cover"
                                />
                                <span
                                  className={`absolute top-2 right-2 w-6 h-6 border flex items-center justify-center ${
                                    selected
                                      ? 'border-gold bg-gold text-teal-abyss'
                                      : 'border-ivory/70 bg-teal-abyss/50 text-transparent'
                                  }`}
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </span>
                              </div>
                              <div className="p-3.5 space-y-1">
                                <span className="font-serif text-lg block leading-tight">
                                  {item.label}
                                </span>
                                <span
                                  className={`text-[11px] leading-snug block ${
                                    selected ? 'text-ivory/80' : 'text-slate'
                                  }`}
                                >
                                  {item.note}
                                </span>
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <div>
                        <label
                          htmlFor="customMaterial"
                          className="block font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-2"
                        >
                          Custom Material Description (Optional / If Other)
                        </label>
                        <input
                          id="customMaterial"
                          type="text"
                          value={customMaterial}
                          onChange={(e) => setCustomMaterial(e.target.value)}
                          placeholder="e.g., Broken jewellery clasps, coloured bottle caps, denim offcuts..."
                          className="w-full border border-teal-deep/25 bg-ivory px-4 py-3 text-sm"
                        />
                      </div>
                    </div>
                  )}

                  {/* STEP 2 — Product Selection with Real Photography */}
                  {step === 2 && (
                    <div className="space-y-6">
                      <div>
                        <h3 className="font-serif text-3xl text-teal-abyss">
                          What Would You Like To Create?
                        </h3>
                        <p className="text-sm text-slate mt-1">
                          Choose a launch object or request a custom creation.
                        </p>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3.5">
                        {PRODUCT_OPTIONS.map((option) => {
                          const selected = productType === option.id;
                          return (
                            <button
                              key={option.id}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => handleSelectProduct(option.id)}
                              className={`border overflow-hidden text-left transition-colors flex flex-col ${
                                selected
                                  ? 'border-teal-deep bg-teal-deep text-ivory ring-1 ring-gold'
                                  : 'border-teal-deep/20 bg-ivory hover:border-teal-deep text-teal-abyss'
                              }`}
                            >
                              {option.image && (
                                <div className="relative h-24 w-full bg-travertine">
                                  <Image
                                    src={option.image}
                                    alt={option.label}
                                    fill
                                    sizes="(max-width: 640px) 50vw, 200px"
                                    className="object-cover"
                                  />
                                </div>
                              )}
                              <div className="p-3.5 flex items-center justify-between gap-2">
                                <span className="font-serif text-lg leading-tight">
                                  {option.label}
                                </span>
                                {selected && (
                                  <Check className="w-4 h-4 text-gold shrink-0" />
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* STEP 3 — Product-Specific Conditional Customization & Sizing */}
                  {step === 3 && (
                    <div className="space-y-6">
                      <div>
                        <h3 className="font-serif text-3xl text-teal-abyss">
                          Customize Your {productType}
                        </h3>
                      </div>

                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-2.5">
                          Interactive Colour Swatches
                        </p>
                        <div className="flex flex-wrap gap-2.5">
                          {COLOUR_SWATCHES.map((swatch) => {
                            const active = colourPreference === swatch.name;
                            return (
                              <button
                                key={swatch.name}
                                type="button"
                                aria-pressed={active}
                                onClick={() => {
                                  setColourPreference(swatch.name);
                                  setColourHex(swatch.hex);
                                }}
                                className={`flex items-center gap-2 px-3.5 py-2 border text-xs ${
                                  active
                                    ? 'border-teal-deep bg-travertine font-semibold'
                                    : 'border-teal-deep/20 bg-ivory'
                                }`}
                              >
                                <span
                                  className="w-4 h-4 rounded-full border border-teal-deep/30"
                                  style={{ backgroundColor: swatch.hex }}
                                />
                                {swatch.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor="sizeSelect"
                            className="block font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-1.5"
                          >
                            {sizeConfig.label}
                          </label>
                          <select
                            id="sizeSelect"
                            value={size}
                            onChange={(e) => setSize(e.target.value)}
                            className="w-full border border-teal-deep/25 bg-ivory px-3.5 py-2.5 text-sm"
                          >
                            {sizeConfig.options.map((sz) => (
                              <option key={sz} value={sz}>
                                {sz}
                              </option>
                            ))}
                          </select>
                        </div>

                        {conditionalConfig && (
                          <div>
                            <label
                              htmlFor="conditionalSelect"
                              className="block font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-1.5"
                            >
                              {conditionalConfig.label}
                            </label>
                            <select
                              id="conditionalSelect"
                              value={conditionalDetail || conditionalConfig.options[0]}
                              onChange={(e) => setConditionalDetail(e.target.value)}
                              className="w-full border border-teal-deep/25 bg-ivory px-3.5 py-2.5 text-sm"
                            >
                              {conditionalConfig.options.map((opt) => (
                                <option key={opt} value={opt}>
                                  {opt}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div>
                          <label
                            htmlFor="designStyle"
                            className="block font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-1.5"
                          >
                            Design Style
                          </label>
                          <select
                            id="designStyle"
                            value={designStyle}
                            onChange={(e) => setDesignStyle(e.target.value)}
                            className="w-full border border-teal-deep/25 bg-ivory px-3.5 py-2.5 text-sm"
                          >
                            {DESIGN_STYLES.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="patternSelect"
                            className="block font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-1.5"
                          >
                            Surface Pattern
                          </label>
                          <select
                            id="patternSelect"
                            value={pattern}
                            onChange={(e) => setPattern(e.target.value)}
                            className="w-full border border-teal-deep/25 bg-ivory px-3.5 py-2.5 text-sm"
                          >
                            {PATTERNS.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="personalText"
                          className="block font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-1.5"
                        >
                          Personalization Text / Initials (Optional)
                        </label>
                        <input
                          id="personalText"
                          type="text"
                          maxLength={24}
                          value={personalText}
                          onChange={(e) => setPersonalText(e.target.value)}
                          placeholder="e.g., S.K. or 2026"
                          className="w-full border border-teal-deep/25 bg-ivory px-3.5 py-2.5 text-sm"
                        />
                      </div>

                      <FileUploadZone
                        folder="logos"
                        label="Optional Crest / Logo Upload"
                        helperText="Stored privately in Supabase Storage. Only authorized WasteWorth staff can view it."
                        items={logoItems}
                        onChange={setLogoItems}
                        variant="compact"
                      />

                      <FileUploadZone
                        folder="references"
                        label="Customization Reference Images (Optional)"
                        helperText="Upload up to 4 inspiration photos or sketches for our studio."
                        multiple
                        maxFiles={4}
                        items={referenceItems}
                        onChange={setReferenceItems}
                        variant="compact"
                      />

                      <div>
                        <label
                          htmlFor="specialInstructions"
                          className="block font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-1.5"
                        >
                          Special Instructions
                        </label>
                        <textarea
                          id="specialInstructions"
                          rows={2}
                          value={specialInstructions}
                          onChange={(e) => setSpecialInstructions(e.target.value)}
                          placeholder="Share custom measurements or the story behind your material..."
                          className="w-full border border-teal-deep/25 bg-ivory px-3.5 py-2.5 text-sm"
                        />
                      </div>
                    </div>
                  )}

                  {/* STEP 4 — Material Photographs */}
                  {step === 4 && (
                    <div className="space-y-6">
                      <div>
                        <h3 className="font-serif text-3xl text-teal-abyss">
                          Upload Photos of Your Material
                        </h3>
                        <p className="text-sm text-slate mt-1">
                          Uploaded photos are stored in a private bucket and
                          reviewed only by authorized WasteWorth staff.
                        </p>
                      </div>

                      <FileUploadZone
                        folder="materials"
                        label="Customer Waste Material Photographs"
                        helperText="Upload up to 6 clear photos of your bottles, cans, caps, or fabric so our studio can assess suitability."
                        multiple
                        maxFiles={6}
                        items={materialItems}
                        onChange={setMaterialItems}
                      />
                    </div>
                  )}

                  {/* STEP 5 — Customer Details (never saved to localStorage) */}
                  {step === 5 && (
                    <div className="space-y-5">
                      <div>
                        <h3 className="font-serif text-3xl text-teal-abyss">
                          Customer Details
                        </h3>
                        <p className="text-sm text-slate mt-1">
                          Your personal information is not saved in browser drafts
                          and is never shared publicly.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                          <label
                            htmlFor="wwFullName"
                            className="block font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-1.5"
                          >
                            Full Name *
                          </label>
                          <input
                            id="wwFullName"
                            type="text"
                            autoComplete="name"
                            value={fullName}
                            onChange={(e) => setFullName(e.target.value)}
                            placeholder="Aarav Mehta"
                            className="w-full border border-teal-deep/25 bg-ivory px-3.5 py-2.5 text-sm"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="wwEmail"
                            className="block font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-1.5"
                          >
                            Email Address *
                          </label>
                          <input
                            id="wwEmail"
                            type="email"
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="aarav@example.com"
                            className="w-full border border-teal-deep/25 bg-ivory px-3.5 py-2.5 text-sm"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="wwPhone"
                            className="block font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-1.5"
                          >
                            Phone / WhatsApp *
                          </label>
                          <input
                            id="wwPhone"
                            type="tel"
                            autoComplete="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="+91 98XXX XXXXX"
                            className="w-full border border-teal-deep/25 bg-ivory px-3.5 py-2.5 text-sm"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="wwCity"
                            className="block font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-1.5"
                          >
                            City *
                          </label>
                          <input
                            id="wwCity"
                            type="text"
                            autoComplete="address-level2"
                            value={city}
                            onChange={(e) => setCity(e.target.value)}
                            placeholder="Bengaluru"
                            className="w-full border border-teal-deep/25 bg-ivory px-3.5 py-2.5 text-sm"
                          />
                        </div>
                      </div>

                      <div>
                        <label
                          htmlFor="wwAddress"
                          className="block font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-1.5"
                        >
                          Address (Optional)
                        </label>
                        <input
                          id="wwAddress"
                          type="text"
                          autoComplete="street-address"
                          value={deliveryAddress}
                          onChange={(e) => setDeliveryAddress(e.target.value)}
                          placeholder="Street, apartment, postal code"
                          className="w-full border border-teal-deep/25 bg-ivory px-3.5 py-2.5 text-sm"
                        />
                      </div>

                      <div>
                        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-teal-deep mb-2">
                          Preferred Contact Method
                        </p>
                        <div className="flex flex-wrap gap-2.5">
                          {(['WhatsApp', 'Email', 'Phone'] as const).map(
                            (method) => (
                              <button
                                key={method}
                                type="button"
                                aria-pressed={preferredContact === method}
                                onClick={() => setPreferredContact(method)}
                                className={`px-4 py-2 border text-xs uppercase tracking-[0.16em] ${
                                  preferredContact === method
                                    ? 'bg-teal-deep text-ivory border-teal-deep'
                                    : 'bg-ivory border-teal-deep/25 text-teal-deep'
                                }`}
                              >
                                {method}
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* STEP 6 — Review & Quotation Notice */}
                  {step === 6 && (
                    <div className="space-y-5">
                      <div>
                        <h3 className="font-serif text-3xl text-teal-abyss">
                          Review Your Request
                        </h3>
                        <p className="text-sm text-slate mt-1">
                          Quotation-based request: no payment is collected today.
                          Final pricing and craft timeline are shared after our
                          studio reviews your materials.
                        </p>
                      </div>

                      <div className="border border-teal-deep/20 bg-ivory p-5 space-y-2.5 text-sm">
                        <p>
                          <span className="text-slate">Materials:</span>{' '}
                          <strong>{materialSummaryText}</strong>
                        </p>
                        <p>
                          <span className="text-slate">Product:</span>{' '}
                          <strong>{productType}</strong>
                        </p>
                        <p>
                          <span className="text-slate">Customization:</span>{' '}
                          <strong>
                            {colourPreference} · {designStyle} · {pattern} ·{' '}
                            {size}
                            {conditionalDetail ? ` · ${conditionalDetail}` : ''}
                          </strong>
                        </p>
                        {personalText && (
                          <p>
                            <span className="text-slate">Text / Initials:</span>{' '}
                            <strong>{personalText}</strong>
                          </p>
                        )}
                        <p>
                          <span className="text-slate">Uploaded Files:</span>{' '}
                          <strong>
                            {totalVerifiedUploads} verified (
                            {verifiedMaterialPaths.length} material,{' '}
                            {verifiedRefPaths.length} reference,{' '}
                            {verifiedLogoItem ? 1 : 0} logo)
                          </strong>
                        </p>
                        <p>
                          <span className="text-slate">Customer:</span>{' '}
                          <strong>
                            {fullName} ({email}, {phone}, {city}) via{' '}
                            {preferredContact}
                          </strong>
                        </p>
                      </div>
                    </div>
                  )}

                  {errorMsg && (
                    <div
                      role="alert"
                      className="flex flex-wrap items-center justify-between gap-3 border border-red-700/35 bg-red-50 px-4 py-3 text-sm text-red-900"
                    >
                      <span className="flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0" />
                        {errorMsg}
                      </span>
                      {step === 6 && (
                        <button
                          type="button"
                          onClick={handleSubmit}
                          className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] border border-red-800/40 px-3 py-1 hover:bg-red-100"
                        >
                          <RotateCcw className="w-3 h-3" />
                          Retry
                        </button>
                      )}
                    </div>
                  )}

                  <div className="pt-5 border-t border-teal-deep/15 flex items-center justify-between gap-4">
                    <button
                      type="button"
                      onClick={prevStep}
                      disabled={step === 1 || submitting}
                      className={`inline-flex items-center gap-2 px-5 py-3 border text-xs uppercase tracking-[0.18em] ${
                        step === 1
                          ? 'opacity-40 cursor-not-allowed border-teal-deep/15 text-slate'
                          : 'border-teal-deep/35 text-teal-deep hover:bg-travertine'
                      }`}
                    >
                      <ChevronLeft className="w-4 h-4" />
                      Back
                    </button>

                    {step < 6 ? (
                      <button
                        type="button"
                        onClick={nextStep}
                        disabled={uploadingFiles}
                        className="inline-flex items-center gap-2 bg-teal-deep text-ivory px-7 py-3.5 text-xs uppercase tracking-[0.2em] font-semibold hover:bg-gold hover:text-teal-abyss transition-colors disabled:opacity-50"
                      >
                        Continue
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleSubmit}
                        disabled={submitting || uploadingFiles}
                        className="inline-flex items-center gap-2 bg-gold text-teal-abyss px-7 py-4 text-xs uppercase tracking-[0.2em] font-semibold hover:bg-teal-deep hover:text-ivory transition-colors disabled:opacity-60"
                      >
                        {submitting
                          ? 'Submitting Request...'
                          : 'SUBMIT MY CREATION REQUEST'}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right Live Studio Order Sheet */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 border border-teal-deep/20 bg-ivory p-5 sm:p-6 space-y-5">
            <div className="border-b border-teal-deep/15 pb-3 flex items-center justify-between">
              <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gold-dark">
                Studio Order Sheet
              </span>
              <span className="font-mono text-[10px] text-slate">
                Quotation-Based
              </span>
            </div>

            <dl className="space-y-3 text-sm">
              <div className="flex justify-between gap-4 border-b border-teal-deep/10 pb-2">
                <dt className="text-slate">Materials</dt>
                <dd className="text-right font-medium text-teal-abyss">
                  {materialSummaryText || 'Not selected'}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-teal-deep/10 pb-2">
                <dt className="text-slate">Product</dt>
                <dd className="text-right font-medium text-teal-abyss">
                  {productType}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-teal-deep/10 pb-2">
                <dt className="text-slate">Colour</dt>
                <dd className="text-right font-medium text-teal-abyss">
                  {colourPreference}
                </dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-teal-deep/10 pb-2">
                <dt className="text-slate">Size</dt>
                <dd className="text-right font-medium text-teal-abyss">
                  {size}
                </dd>
              </div>
              {conditionalDetail && (
                <div className="flex justify-between gap-4 border-b border-teal-deep/10 pb-2">
                  <dt className="text-slate">
                    {conditionalConfig?.label || 'Specification'}
                  </dt>
                  <dd className="text-right font-medium text-teal-abyss">
                    {conditionalDetail}
                  </dd>
                </div>
              )}
              <div className="flex justify-between gap-4 border-b border-teal-deep/10 pb-2">
                <dt className="text-slate">Uploads</dt>
                <dd className="text-right font-medium text-teal-abyss">
                  {totalVerifiedUploads} verified
                </dd>
              </div>
              <div className="flex justify-between gap-4 pt-1">
                <dt className="text-slate">Pricing</dt>
                <dd className="text-right text-xs text-gold-dark font-medium">
                  Custom quote after review
                </dd>
              </div>
            </dl>

            <div className="pt-3 border-t border-teal-deep/10">
              <Link
                href="/track"
                className="text-xs font-mono uppercase tracking-[0.16em] text-teal-deep hover:text-gold-dark underline"
              >
                Already submitted? Track order →
              </Link>
            </div>
          </aside>
        </div>
      </div>
    </section>
  );
}
