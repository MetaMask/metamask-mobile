export interface SocialAppealRequest {
  email: string;
  description: string;
  title?: string;
}

export interface SocialAppealResponse {
  ticketId: string;
}
