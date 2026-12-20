const guestComplaintTokens = new Map();

export function getGuestComplaintToken(reference) {
  return guestComplaintTokens.get(reference) ?? '';
}

export function setGuestComplaintToken(reference, token) {
  guestComplaintTokens.set(reference, token);
}

export function clearGuestComplaintToken(reference) {
  guestComplaintTokens.delete(reference);
}
