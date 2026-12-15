/* eslint-env jest */
jest.setTimeout(30000);

// Explicit test-harness environment declaration for offline unit/UI suites.
// Production env.ts itself never defaults missing EXPO_PUBLIC_APP_ENV to 'development'.
if (process.env.EXPO_PUBLIC_APP_ENV === undefined) {
  process.env.EXPO_PUBLIC_APP_ENV = 'development';
}

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

// In-memory mock for expo-secure-store in test environments
const secureStoreState = {};
jest.mock('expo-secure-store', () => ({
  setItemAsync: jest.fn(async (key, value) => {
    secureStoreState[key] = String(value);
  }),
  getItemAsync: jest.fn(async (key) => {
    return secureStoreState[key] !== undefined ? secureStoreState[key] : null;
  }),
  deleteItemAsync: jest.fn(async (key) => {
    delete secureStoreState[key];
  }),
  isAvailableAsync: jest.fn(async () => true),
  __resetMock: () => {
    for (const k of Object.keys(secureStoreState)) {
      delete secureStoreState[k];
    }
  },
}));

// In-memory mock for expo-notifications
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  requestPermissionsAsync: jest.fn(async () => ({ status: 'granted' })),
  getExpoPushTokenAsync: jest.fn(async () => ({ data: 'ExponentPushToken[mock-test-token-123]' })),
  setNotificationChannelAsync: jest.fn(async () => {}),
  AndroidImportance: { MAX: 5 },
}));

// Mock for expo-print
jest.mock('expo-print', () => ({
  printToFileAsync: jest.fn(async ({ base64 }) => ({
    uri: 'file:///mock-unscoped-host-cache/Print/print-temp.pdf',
    numberOfPages: 1,
    ...(base64 ? { base64: 'JVBERi0xLjQgbW9jayBwZGYgY29udGVudA==' } : {}),
  })),
  printAsync: jest.fn(async () => {}),
}));

// Mock for expo-sharing
jest.mock('expo-sharing', () => ({
  isAvailableAsync: jest.fn(async () => true),
  shareAsync: jest.fn(async () => {}),
}));

// Mock for expo-clipboard
jest.mock('expo-clipboard', () => ({
  setStringAsync: jest.fn(async () => true),
  getStringAsync: jest.fn(async () => ''),
}));

// Mock for expo-font (Expo SDK 58 / v58.0.11 runtime loader)
jest.mock('expo-font', () => ({
  useFonts: jest.fn(() => [true, null]),
  loadAsync: jest.fn(async () => {}),
  isLoaded: jest.fn(() => true),
  isLoading: jest.fn(() => false),
  getLoadedFonts: jest.fn(() => ['PlayfairDisplay-SemiBold']),
}));

// Mock for expo-file-system (Expo SDK 58 File & Paths API)
const mockFileCreate = jest.fn();
const mockFileWrite = jest.fn(async () => {});
const mockFileDelete = jest.fn();

jest.mock('expo-file-system', () => {
  const cacheDirectory = { uri: 'file:///mock-scoped-cache/' };
  const documentDirectory = { uri: 'file:///mock-scoped-documents/' };

  const MockFile = jest.fn().mockImplementation((...uris) => {
    const joined = uris
      .map((part) => (typeof part === 'string' ? part : part?.uri || ''))
      .reduce((acc, part) => {
        if (!acc) return part;
        return `${acc.replace(/\/+$/, '')}/${part.replace(/^\/+/, '')}`;
      }, '');

    return {
      uri: joined,
      exists: true,
      create: mockFileCreate,
      write: mockFileWrite,
      delete: mockFileDelete,
    };
  });

  return {
    Paths: {
      cache: cacheDirectory,
      document: documentDirectory,
    },
    File: MockFile,
    Directory: jest.fn((...uris) => ({
      uri: uris.map((part) => (typeof part === 'string' ? part : part?.uri || '')).join('/'),
    })),
    EncodingType: {
      UTF8: 'utf8',
      Base64: 'base64',
    },
    __mockFileMethods: {
      create: mockFileCreate,
      write: mockFileWrite,
      delete: mockFileDelete,
    },
  };
});

// Mock for expo-splash-screen
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(async () => true),
  hideAsync: jest.fn(async () => true),
}));

// Mock for expo-device
jest.mock('expo-device', () => ({
  isDevice: true,
}));

// Mock for expo-constants
jest.mock('expo-constants', () => ({
  expoConfig: {
    extra: {},
  },
}));

// Mock for expo-status-bar
jest.mock('expo-status-bar', () => ({
  StatusBar: () => null,
}));

// Mock for react-native-safe-area-context
jest.mock('react-native-safe-area-context', () => {
  const inset = { top: 44, right: 0, bottom: 34, left: 0 };
  return {
    SafeAreaProvider: ({ children }) => children,
    SafeAreaConsumer: ({ children }) => children(inset),
    SafeAreaView: 'SafeAreaView',
    useSafeAreaInsets: () => inset,
    useSafeAreaFrame: () => ({ x: 0, y: 0, width: 390, height: 844 }),
  };
});

jest.mock('react-native', () => ({
  Platform: {
    OS: 'android',
    select: jest.fn((dict) => dict.android || dict.default),
  },
  StyleSheet: {
    create: (styles) => styles,
    absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  },
  AccessibilityInfo: {
    isReduceMotionEnabled: jest.fn(async () => false),
  },
  Dimensions: {
    get: jest.fn(() => ({ width: 390, height: 844, scale: 2, fontScale: 1 })),
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  },
  BackHandler: {
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    removeEventListener: jest.fn(),
    exitApp: jest.fn(),
  },
  AppState: {
    currentState: 'active',
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
    removeEventListener: jest.fn(),
  },
  useWindowDimensions: () => ({ width: 390, height: 844 }),
  Animated: {
    Value: jest.fn((val) => ({
      interpolate: jest.fn(),
      setValue: jest.fn(),
      _value: val,
    })),
    timing: jest.fn(() => ({
      start: (cb) => cb && cb({ finished: true }),
    })),
    parallel: jest.fn(() => ({
      start: (cb) => cb && cb({ finished: true }),
    })),
    sequence: jest.fn(() => ({
      start: (cb) => cb && cb({ finished: true }),
    })),
    delay: jest.fn(() => ({
      start: (cb) => cb && cb({ finished: true }),
    })),
    loop: jest.fn(() => ({
      start: (cb) => cb && cb({ finished: true }),
      stop: jest.fn(),
    })),
    View: 'Animated.View',
    Image: 'Animated.Image',
    Text: 'Animated.Text',
  },
  Easing: {
    out: jest.fn((e) => e),
    inOut: jest.fn((e) => e),
    quad: jest.fn(),
    cubic: jest.fn(),
    bezier: jest.fn(),
  },
  View: 'View',
  Text: 'Text',
  Image: 'Image',
  TouchableOpacity: 'TouchableOpacity',
  ScrollView: 'ScrollView',
  Modal: 'Modal',
  ActivityIndicator: 'ActivityIndicator',
  TextInput: 'TextInput',
  Alert: {
    alert: jest.fn(),
  },
  Share: {
    share: jest.fn(async () => ({ action: 'sharedAction', activityType: undefined })),
  },
  Linking: {
    openURL: jest.fn(async () => true),
    canOpenURL: jest.fn(async () => true),
    openSettings: jest.fn(async () => true),
    getInitialURL: jest.fn(async () => null),
    addEventListener: jest.fn(() => ({ remove: jest.fn() })),
  },
  Keyboard: {
    dismiss: jest.fn(),
  },
  PanResponder: {
    create: (config) => ({
      panHandlers: {
        onStartShouldSetResponder: config.onStartShouldSetPanResponder || (() => false),
        onMoveShouldSetResponder: config.onMoveShouldSetPanResponder || (() => false),
        onResponderRelease: config.onPanResponderRelease || (() => {}),
        onResponderTerminationRequest: config.onPanResponderTerminationRequest || (() => true),
        onResponderTerminate: config.onPanResponderTerminate || (() => {}),
      },
    }),
  },
}));

// Mock for expo-location
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted', granted: true })),
  getForegroundPermissionsAsync: jest.fn(async () => ({ status: 'granted', granted: true })),
  getCurrentPositionAsync: jest.fn(async () => ({
    coords: {
      latitude: 6.5186,
      longitude: 3.3983,
      altitude: 0,
      accuracy: 10,
      altitudeAccuracy: 10,
      heading: 0,
      speed: 0,
    },
    timestamp: Date.now(),
  })),
  getLastKnownPositionAsync: jest.fn(async () => ({
    coords: {
      latitude: 6.5186,
      longitude: 3.3983,
      altitude: 0,
      accuracy: 10,
      altitudeAccuracy: 10,
      heading: 0,
      speed: 0,
    },
    timestamp: Date.now(),
  })),
  reverseGeocodeAsync: jest.fn(async ({ latitude, longitude }) => [
    {
      city: 'Lagos',
      district: 'Akoka',
      street: 'University Road',
      region: 'Lagos State',
      subregion: 'Yaba',
      country: 'Nigeria',
      postalCode: '100001',
      name: 'UNILAG Campus',
    },
  ]),
  Accuracy: {
    Lowest: 1,
    Low: 2,
    Balanced: 3,
    High: 4,
    Highest: 5,
    BestForNavigation: 6,
  },
  PermissionStatus: {
    GRANTED: 'granted',
    DENIED: 'denied',
    UNDETERMINED: 'undetermined',
  },
}));

jest.mock('react-native-svg', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  const createMockComponent = (name) => {
    const Component = (props) => React.createElement(name, props, props ? props.children : null);
    Component.displayName = name;
    return Component;
  };
  return {
    __esModule: true,
    default: createMockComponent('Svg'),
    Svg: createMockComponent('Svg'),
    Path: createMockComponent('Path'),
    G: createMockComponent('G'),
    Defs: createMockComponent('Defs'),
    LinearGradient: createMockComponent('LinearGradient'),
    RadialGradient: createMockComponent('RadialGradient'),
    Stop: createMockComponent('Stop'),
    Circle: createMockComponent('Circle'),
    Rect: createMockComponent('Rect'),
    ClipPath: createMockComponent('ClipPath'),
    Mask: createMockComponent('Mask'),
    Text: createMockComponent('Text'),
    TSpan: createMockComponent('TSpan'),
    Use: createMockComponent('Use'),
    Symbol: createMockComponent('Symbol'),
    Pattern: createMockComponent('Pattern'),
    Line: createMockComponent('Line'),
    Polyline: createMockComponent('Polyline'),
    Polygon: createMockComponent('Polygon'),
  };
});

// Mock for react-native-webview (Expo SDK 58 / v14.0.1)
jest.mock('react-native-webview', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require('react');
  const MockWebView = React.forwardRef((props, ref) => {
    if (ref && typeof ref === 'object') {
      ref.current = {
        reload: jest.fn(),
        goBack: jest.fn(),
        goForward: jest.fn(),
        injectJavaScript: jest.fn(),
        stopLoading: jest.fn(),
      };
    }
    return React.createElement('WebView', props, props ? props.children : null);
  });
  MockWebView.displayName = 'WebView';
  return {
    __esModule: true,
    default: MockWebView,
    WebView: MockWebView,
  };
});

