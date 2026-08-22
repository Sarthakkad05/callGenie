export interface MessagingProvider {
  /**
   * Send an SMS message to a customer.
   * Returns a message ID if successful.
   */
  sendSms(businessId: string, to: string, message: string): Promise<string>;
}
