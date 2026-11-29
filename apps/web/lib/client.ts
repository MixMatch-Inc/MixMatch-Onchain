"use client";
export interface Res<T = any> { ok: boolean; status: number; data: T }
/** Browser → same-origin gateway. Never sends identities: the server derives them from the session cookie. */
export async function api<T = any>(method: string, path: string, body?: unknown): Promise<Res<T>> {
  try {
    const r = await fetch(`/api${path}`, { method, headers: body !== undefined ? { "content-type": "application/json" } : undefined, body: body !== undefined ? JSON.stringify(body) : undefined, credentials: "same-origin" });
    const text = await r.text();
    let data: any = null; try { data = text ? JSON.parse(text) : null; } catch { /* non-JSON */ }
    return { ok: r.ok, status: r.status, data };
  } catch { return { ok: false, status: 0, data: { message: "network_error" } as any }; }
}
export const errMsg = (r: Res): string => {
  const m = Array.isArray(r.data?.message) ? r.data.message[0] : r.data?.message;
  const map: Record<string, string> = {
    network_error: "Can't reach MixMatch. Check your connection and try again.", sign_in_required: "Please sign in first.", profile_required: "Finish setting up your profile first.", profile_suspended: "Your profile is suspended.",
    rate_limited: "Too many attempts. Please wait a bit and try again.", invalid_or_expired_code: "That code didn't work. It may have expired, so request a new one.", consent_required: "Please confirm you're 18+ and accept the terms.",
    handle_taken: "That handle is taken.", handle_reserved: "That handle isn't available.", not_taking_bookings: "They aren't taking bookings right now.", already_pending: "You already have a pending request with them.",
    already_applied: "You've already applied to this gig.", role_mismatch: "This gig is looking for different roles than yours.", gig_closed: "This gig is closed.", date_in_past: "Pick a date in the future.", date_too_far: "That date is too far ahead.", date_invalid: "That date isn't valid.",
    duplicate_post: "You already shared that a moment ago.", members_only: "This Circle is for members. Join to see its posts.", join_required: "Join this Circle to post in it.", mfa_required: "Verify your staff code first.",
    link_unsupported_provider: "That link isn't from a supported music service.", link_https_required: "Music links must start with https://.", link_invalid_url: "That doesn't look like a valid link.", link_too_long: "That link is too long.", link_credentials_not_allowed: "Links can't contain a username or password.", link_bad_port: "That link isn't supported.",
    messages_disabled: "This member isn't accepting messages.", demo_profile: "This is a demo profile, so it can't receive messages.", email_unavailable: "That email can't be used.", same_email: "That's already your email.", not_appealable: "This decision can no longer be appealed.", appeal_window_closed: "The appeal window has closed.", already_appealed: "You've already appealed this decision.", conflict_of_interest: "You can't rule on your own case.", not_enrolled: "Set up two-step verification first.", invalid_code: "That code didn't work.", already_enrolled: "Two-step verification is already set up.",
    already_reported: "You've already reported this.", recent_login_required: "For safety, sign in again and retry within 15 minutes.", confirmation_mismatch: "That doesn't match.", internal_error: "Something went wrong on our side. Try again.", payload_too_large: "That's too large.", api_unreachable: "MixMatch is temporarily unavailable.",
  };
  if (r.status === 404) return "That's no longer available.";
  return (m && map[m]) || (r.status === 400 ? "Please check the details and try again." : r.status === 429 ? map.rate_limited : "Something went wrong. Try again.");
};
