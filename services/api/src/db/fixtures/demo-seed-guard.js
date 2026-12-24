export function assertDemoSeedAllowed() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Demo seeds are disabled in production');
  }
}
