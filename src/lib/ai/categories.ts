// Review / message categories used by AI classification and preset replies.
// Each workspace writes one preset reply per category (per language).

export const CATEGORIES = [
  "praise", // happy customer, general thanks
  "praise_staff", // names or praises a staff member
  "complaint_service", // rude staff, slow service
  "complaint_quality", // product/food/work quality
  "complaint_price", // too expensive, billing problem
  "complaint_wait", // waiting time, delays
  "question_hours", // opening hours, holidays
  "question_booking", // appointments, reservations, availability
  "question_price", // asks for prices/quotes
  "question_location", // directions, parking
  "spam", // off-topic, fake, abusive
  "other",
] as const;

export type Category = (typeof CATEGORIES)[number];

export const DEFAULT_TEMPLATES: Record<Category, string> = {
  praise: "Thank you so much, {name}! We're thrilled you had a great experience at {business} and look forward to seeing you again.",
  praise_staff: "Thank you, {name}! We'll pass your kind words on to the team. See you again soon at {business}.",
  complaint_service: "Hi {name}, we're sorry your experience fell short. This isn't the standard we hold ourselves to. Please contact us so we can make it right.",
  complaint_quality: "Hi {name}, thank you for the honest feedback, and we're sorry about the quality. We've shared this with the team; please reach out so we can fix it.",
  complaint_price: "Hi {name}, thanks for your feedback on pricing. We'd love to explain what's included and look at options for you. Please get in touch.",
  complaint_wait: "Hi {name}, we apologise for the wait. We're working on our scheduling so it doesn't happen again, and we hope to welcome you back.",
  question_hours: "Hi {name}, thanks for asking! Our current opening hours are always up to date on our Google profile. We look forward to seeing you.",
  question_booking: "Hi {name}, thanks for your interest! You can book through the link on our profile or call us and we'll find a time that suits you.",
  question_price: "Hi {name}, thanks for asking! Prices depend on what you need, so please contact us and we'll send you a quick quote.",
  question_location: "Hi {name}, you'll find directions on our Google profile. Let us know if you need any help finding us!",
  spam: "",
  other: "Thank you for your feedback, {name}. We appreciate you taking the time to share it with {business}.",
};

export function fillTemplate(body: string, vars: { name: string; business: string }): string {
  const first = vars.name.split(" ")[0] || vars.name;
  return body.replaceAll("{name}", first).replaceAll("{business}", vars.business);
}
