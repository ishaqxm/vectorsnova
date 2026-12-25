const { z } = require('zod');

const enquirySchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email().max(254),
  company: z.string().trim().max(150).optional().or(z.literal('')),
  service: z.string().trim().max(100).optional().or(z.literal('')),
  deadline: z.string().trim().max(100).optional().or(z.literal('')),
  budget: z.string().trim().max(100).optional().or(z.literal('')),
  message: z.string().trim().min(10).max(5000),
  website: z.string().max(200).optional().or(z.literal(''))
});

const statusSchema = z.object({
  status: z.enum(['new', 'in_progress', 'replied', 'closed', 'spam'])
});

module.exports = { enquirySchema, statusSchema };
