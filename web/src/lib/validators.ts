import { z } from "zod";

// ---- Gate ----
export const createGateSchema = z.object({
  name: z.string().min(2, "Gate name is required"),
  location: z.string().optional().or(z.literal("")),
  isActive: z.boolean().default(true),
});

export const updateGateSchema = createGateSchema.partial();

// ---- Flat ----
export const createFlatSchema = z.object({
  flatNumber: z.string().min(1, "Flat number is required"),
  building: z.string().optional().or(z.literal("")),
  floor: z.coerce.number().int().optional(),
});

export const updateFlatSchema = createFlatSchema.partial();

// ---- Resident ----
export const createResidentSchema = z.object({
  flatId: z.string().uuid("Invalid flat ID"),
  name: z.string().min(2, "Name must be at least 2 characters"),
  phone: z.string().min(10, "Phone must be at least 10 digits"),
  email: z.email("Invalid email").optional().or(z.literal("")),
  isPrimary: z.boolean().default(false),
  username: z.string().min(3, "Username must be at least 3 characters").optional().or(z.literal("")),
  password: z.string().min(6, "Password must be at least 6 characters").optional().or(z.literal("")),
  role: z.enum(["resident", "secretary"]).default("resident"),
});

export const updateResidentSchema = createResidentSchema.partial();

// ---- Guard ----
export const createGuardSchema = z.object({
  name: z.string().min(2, "Name required"),
  phone: z.string().optional().or(z.literal("")),
  username: z.string().min(3, "Username must be at least 3 characters"),
  password: z.string().min(6, "Password must be at least 6 characters"),
  assignedGateId: z.string().uuid().nullable().optional().or(z.literal("")),
});

export const updateGuardSchema = z.object({
  name: z.string().min(2, "Name required").optional(),
  phone: z.string().nullable().optional().or(z.literal("")),
  username: z.string().min(3, "Username must be at least 3 characters").optional(),
  password: z.string().min(6, "Password must be at least 6 characters").optional().or(z.literal("")),
  assignedGateId: z.string().uuid().nullable().optional().or(z.literal("")),
  isActive: z.boolean().optional(),
});

// ---- Vehicle ----
export const createVehicleSchema = z.object({
  residentId: z.string().uuid("Invalid resident ID"),
  vehicleNumber: z.string().min(4, "Vehicle number required").transform((v) => v.toUpperCase()),
  vehicleType: z.enum(["car", "bike", "scooter", "other"]).optional(),
  make: z.string().optional(),
});

// ---- Staff ----
const timeHHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Time must be in HH:MM format");

export const createStaffSchema = z.object({
  registeredById: z.string().uuid("Invalid resident ID").optional(),
  flatId: z.string().uuid("Invalid flat ID").optional(),
  name: z.string().min(2, "Name required"),
  phone: z.string().optional().or(z.literal("")),
  role: z.string().min(1, "Role required"), // e.g. "maid", "driver"
  clearanceLevel: z.enum(["flat", "building", "society"]).optional(),
  allowedTimeWindow: z
    .object({ start: timeHHMM, end: timeHHMM })
    .optional(),
});

export const staffFlatAssignmentSchema = z.object({
  flatId: z.string().uuid("Invalid flat ID").optional(),
});

export const updateStaffSchema = z.object({
  name: z.string().min(2, "Name required").optional(),
  phone: z.string().nullable().optional().or(z.literal("")),
  role: z.string().min(1, "Role required").optional(),
  clearanceLevel: z.enum(["flat", "building", "society"]).optional(),
  allowedTimeWindow: z
    .object({ start: timeHHMM, end: timeHHMM })
    .nullable()
    .optional(),
});

// ---- Visit ----
export const createVisitSchema = z.object({
  gateId: z.string().uuid().optional().or(z.literal("")),
  guardId: z.string().uuid().optional().or(z.literal("")),
  flatId: z.string().uuid(),
  purpose: z.string().min(1, "Purpose required"),
  visitType: z.string().default("visitor"), // visitor | delivery | contractor
  // Visitor info
  visitorName: z.string().min(2),
  visitorPhone: z.string().optional(),
  visitorIdType: z.string().optional(),
  visitorIdNumber: z.string().optional(),
  // Optional photo path (set after live photo capture)
  photoUrl: z.string().optional(),
  vehicleNumber: z.string().optional(),
  // Anti-impersonation and ID document record
  idDocument: z
    .object({
      documentType: z.string(),
      idCategory: z.string().default("other"),
      extractedData: z.record(z.string(), z.unknown()).default({}),
      rawImageUrl: z.string(),
      idNumber: z.string().optional(),
      formatValid: z.boolean().optional(),
      idPhotoUrl: z.string().optional(),
    })
    .optional(),
  impersonationCheck: z
    .object({
      similarityScore: z.number(),
      result: z.string(), // match | mismatch | no_face
      livePhotoUrl: z.string(),
      idPhotoUrl: z.string(),
      guardDecision: z.string().optional(),
      previousUsage: z.record(z.string(), z.unknown()).optional(),
    })
    .optional(),
});

// ---- Entry ----
export const createEntrySchema = z.object({
  gateId: z.string().uuid().optional().or(z.literal("")),
  guardId: z.string().uuid().optional().or(z.literal("")),
  personType: z.enum(["resident", "visitor", "staff", "vehicle", "unknown"]),
  personId: z.string().default("unknown"),
  visitId: z.string().uuid().optional().or(z.literal("")),
  method: z.string().default("manual"), // face | manual | plate
  confidence: z.number().min(0).max(1).optional(),
  photoUrl: z.string().optional(),
  vehicleNumber: z.string().optional(),
  plateScan: z
    .object({
      plateImageUrl: z.string().optional(),
      extractedNumber: z.string().optional(),
      ocrConfidence: z.number().optional(),
      manualOverride: z.string().optional(),
      matchedVehicleId: z.string().uuid().optional().nullable(),
      verificationStatus: z.string().default("unverified"),
    })
    .optional(),
});
