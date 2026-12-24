export function assertDemoSeedAllowed() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Demo seeds are disabled in production without ALLOW_DEMO_SEED=true');
  }
}
