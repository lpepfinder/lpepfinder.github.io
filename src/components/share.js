/** The share sheet on phones, else the link copied: true when it was copied, so the page can say so. */
export async function shareLink(url, title) {
  try {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) { await navigator.share({ title, url }); return false; }
    await navigator.clipboard.writeText(url);
    return true;
  } catch { return false; /* dismissed or blocked: nothing to say */ }
}
