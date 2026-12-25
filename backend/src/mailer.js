const nodemailer = require('nodemailer');
require('dotenv').config();

let transporter = null;
if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: String(process.env.SMTP_SECURE).toLowerCase() === 'true',
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
  });
}

async function sendEnquiryNotification(enquiry) {
  if (!transporter || !process.env.CONTACT_TO_EMAIL) return { sent: false, reason: 'smtp_not_configured' };
  const from = process.env.MAIL_FROM || process.env.SMTP_USER;
  await transporter.sendMail({
    from,
    to: process.env.CONTACT_TO_EMAIL,
    replyTo: enquiry.email,
    subject: `New Vectors Nova enquiry — ${enquiry.name}`,
    text: [
      `Name: ${enquiry.name}`,
      `Email: ${enquiry.email}`,
      `Company / Brand: ${enquiry.company || '-'}`,
      `Service: ${enquiry.service || '-'}`,
      `Deadline: ${enquiry.deadline || '-'}`,
      `Budget: ${enquiry.budget || '-'}`,
      '',
      'Project details:',
      enquiry.message,
      '',
      `Enquiry ID: ${enquiry.id}`
    ].join('\n')
  });
  return { sent: true };
}

module.exports = { sendEnquiryNotification };
