const SibApiV3Sdk = require("sib-api-v3-sdk");

let apiInstance = null;

function getTransactionalEmailApi() {
  const apiKey = String(process.env.BREVO_API_KEY || "").trim();
  if (!apiKey) throw new Error("BREVO_API_KEY is missing in .env");

  const client = SibApiV3Sdk.ApiClient.instance;
  client.authentications["api-key"].apiKey = apiKey;
  if (!apiInstance) apiInstance = new SibApiV3Sdk.TransactionalEmailsApi();
  return apiInstance;
}

exports.sendBrevoEmail = async ({
  to,
  subject,
  html,
  text = "",
}) => {
  try {
    const senderEmail = String(process.env.BREVO_SENDER_EMAIL || "").trim();
    if (!to) return { success: false, error: "Recipient email is missing" };
    if (!senderEmail) return { success: false, error: "BREVO_SENDER_EMAIL is missing in .env" };

    const api = getTransactionalEmailApi();
    const message = new SibApiV3Sdk.SendSmtpEmail();
    message.sender = {
      email: senderEmail,
      name: process.env.BREVO_SENDER_NAME || "Selbuy",
    };
    message.to = [{ email: to }];
    message.subject = subject;
    message.htmlContent = html;
    if (text) message.textContent = text;

    const response = await api.sendTransacEmail(message);
    const messageId = response?.messageId || response?.messageID || null;

    return {
      success: true,
      messageId,
      response,
    };
  } catch (error) {
    const status = error?.response?.status || error?.status || "unknown";
    const details =
      error?.response?.body?.message ||
      error?.response?.data?.message ||
      error?.message ||
      "Brevo email sending failed";
    console.error("Brevo email delivery failed", { status, details: String(details).slice(0, 500) });
    return {
      success: false,
      status,
      error: String(details),
    };
  }
};