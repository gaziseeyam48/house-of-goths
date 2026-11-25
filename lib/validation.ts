import { z } from "zod";
import { PAYMENT_METHODS } from "./payments";

export const productSchema = z.object({
  name: z.string().min(2).max(120),
  category_id: z.string().uuid().nullable(),
  purchase_price: z.coerce.number().min(0),
  selling_price: z.coerce.number().positive(),
  low_stock_threshold: z.coerce.number().int().min(0).default(2),
  description: z.string().max(2000).optional().nullable(),
  image_url: z.string().max(2000).optional().nullable(),
});

export const customerSchema = z.object({
  full_name: z.string().min(2),
  phone: z.string().min(6).max(30),
  address: z.string().max(500).optional().nullable(),
  category_id: z.string().uuid().nullable(),
  notes: z.string().max(1000).optional().nullable(),
});

export const categorySchema = z.object({
  name: z.string().trim().min(2, "Category name must be at least 2 characters").max(80),
});

export const paymentSchema = z.object({
  amount: z.coerce.number().positive("Amount must be greater than zero"),
  method: z.enum(PAYMENT_METHODS),
  kind: z.enum(["payment", "refund"]),
  notes: z.string().max(500).optional(),
});

export const expenseSchema = z.object({
  title: z.string().trim().min(2, "Title must be at least 2 characters").max(160),
  category: z.string().trim().min(2, "Category is required").max(80),
  amount: z.coerce.number().positive("Amount must be greater than zero"),
  expense_date: z.string().min(10, "Valid date is required"),
  notes: z.string().max(1000).optional().nullable(),
});
