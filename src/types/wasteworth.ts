export type ProductCategory =
  | 'Keychains'
  | 'Earrings'
  | 'Rings'
  | 'Bangles'
  | 'Vases';

export interface ProductItem {
  id: string;
  slug: string;
  name: string;
  category: ProductCategory;
  shortDescription: string;
  materialUsed: string;
  customizationAvailable: string[];
  indicativePrice: string;
  image: string;
  isConceptRender?: boolean;
  isActive: boolean;
  displayOrder: number;
  createdAt?: string;
}

export type RequestStatus =
  | 'NEW'
  | 'UNDER_REVIEW'
  | 'QUOTED'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'IN_PRODUCTION'
  | 'COMPLETED'
  | 'CANCELLED';

export const ORDER_STATUS_LABELS: Record<RequestStatus, string> = {
  NEW: 'Submitted',
  UNDER_REVIEW: 'Under Review',
  QUOTED: 'Quoted',
  ACCEPTED: 'Accepted',
  REJECTED: 'Rejected',
  IN_PRODUCTION: 'In Production',
  COMPLETED: 'Completed',
  CANCELLED: 'Cancelled',
};

export interface UploadedImageItem {
  id: string;
  name: string;
  size: number;
  storagePath?: string;
  dataUrl?: string;
  signedUrl?: string;
}

export interface CustomCreationRequest {
  id: string;
  referenceNumber: string;
  createdAt: string;
  updatedAt: string;
  status: RequestStatus;
  adminNotes: string;
  customerUpdateNote?: string;
  estimatedPrice: number | null;
  finalQuotedPrice: number | null;
  trackingTokenHash?: string;
  idempotencyKey?: string;
  materials: string[];
  customMaterial: string;
  productType: string;
  customization: {
    colourPreference: string;
    colourHex: string;
    designStyle: string;
    pattern: string;
    size: string;
    personalText: string;
    logoPath?: string;
    logoSignedUrl?: string;
    logoName?: string;
    specialInstructions: string;
  };
  uploadedImagePaths: string[];
  uploadedImages: UploadedImageItem[];
  referenceImagePaths?: string[];
  referenceImages?: UploadedImageItem[];
  customer: {
    fullName: string;
    email: string;
    phone: string;
    city: string;
    deliveryAddress: string;
    preferredContact: 'WhatsApp' | 'Email' | 'Phone';
  };
}

export interface DecorEnquiry {
  id: string;
  referenceNumber: string;
  createdAt: string;
  updatedAt: string;
  status: RequestStatus;
  adminNotes: string;
  customerUpdateNote?: string;
  eventType?: string;
  eventDate?: string | null;
  eventLocation?: string;
  organizationName: string;
  productType: string;
  approximateQuantity: string;
  logoPath?: string;
  logoSignedUrl?: string;
  logoName?: string;
  colourPreferences: string;
  designPreferences: string;
  budgetRange: string;
  specialInstructions: string;
  contactName: string;
  email: string;
  phone: string;
  city: string;
}

export interface QuotationRecord {
  id: string;
  requestId: string | null;
  decorEnquiryId: string | null;
  entityRef?: string;
  basePricePaise: number;
  customizationFeePaise: number;
  materialFeePaise: number;
  discountPaise: number;
  shippingFeePaise: number;
  finalTotalPaise: number;
  currency: 'INR';
  validUntil: string | null;
  customerNotes: string;
  internalNotes: string;
  createdByEmail: string;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerVisibleQuotation {
  basePriceInr: number;
  customizationFeeInr: number;
  materialFeeInr: number;
  discountInr: number;
  shippingFeeInr: number;
  finalTotalInr: number;
  currency: 'INR';
  validUntil: string | null;
  customerNotes: string;
  updatedAt: string;
}

export interface AdminAuditLogRecord {
  id: string;
  actorUserId: string | null;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  entityRef: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface SubmissionsStore {
  products: ProductItem[];
  requests: CustomCreationRequest[];
  decorEnquiries: DecorEnquiry[];
}
