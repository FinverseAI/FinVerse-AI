"use client";

// Item 15 killed the scroll-reveal opacity-0 trap: content is always
// visible, so this component is now a no-op kept for backwards
// compatibility (the test suite imports it). It adds no classes and
// hides nothing.
export default function LandingMotion() {
  return null;
}
