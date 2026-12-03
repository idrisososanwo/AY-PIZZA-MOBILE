import { ExpoConfig, ConfigContext } from 'expo/config';

export type AppVariant = 'customer' | 'ops';

export default ({ config }: ConfigContext): ExpoConfig => {
  const rawVariant = process.env.APP_VARIANT || process.env.EXPO_PUBLIC_APP_VARIANT;
  const variant: AppVariant = rawVariant === 'ops' ? 'ops' : 'customer';
  const isOps = variant === 'ops';

  return {
    ...config,
    name: isOps ? 'AY Pizza Operations' : (config.name ?? 'AY Pizza'),
    slug: config.slug ?? 'ay-pizza',
    ios: {
      ...config.ios,
      supportsTablet: true,
      bundleIdentifier: isOps ? 'ng.aypizza.ops' : (config.ios?.bundleIdentifier ?? 'ng.aypizza.app'),
    },
    android: {
      ...config.android,
      package: isOps ? 'ng.aypizza.ops' : (config.android?.package ?? 'ng.aypizza.app'),
      versionCode: config.android?.versionCode ?? 2,
    },
    extra: {
      ...config.extra,
      appVariant: variant,
    },
  };
};

