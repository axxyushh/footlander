/** The picture someone chose or brought from their sign-in, or null for Clerk's stand-in. */
export function clerkPhoto(user: { hasImage: boolean; imageUrl: string } | null | undefined): string | null {
  return user?.hasImage && /^https:\/\/(img\.clerk\.com|images\.clerk\.dev)\//.test(user.imageUrl) ? user.imageUrl : null;
}
