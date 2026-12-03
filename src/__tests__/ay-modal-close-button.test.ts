import { AYModalCloseButton } from '../components/common/AYModalCloseButton';
import { LayoutMetrics, Palette } from '../theme';

describe('AYModalCloseButton — Phase 2 Reusable Modal Close Button', () => {
  it('enforces accessibility touch target of >= 44x44dp', () => {
    expect(LayoutMetrics.minTouchTarget).toBeGreaterThanOrEqual(44);

    const button = AYModalCloseButton({
      onPress: jest.fn(),
    }) as any;

    const flatStyles = [button.props.style].flat(Infinity).filter(Boolean);
    const flattened = Object.assign({}, ...flatStyles);

    expect(flattened.minWidth).toBeGreaterThanOrEqual(44);
    expect(flattened.minHeight).toBeGreaterThanOrEqual(44);
  });

  it('renders a 36x36dp visible circular surface', () => {
    const button = AYModalCloseButton({
      onPress: jest.fn(),
    }) as any;

    const surfaceElement = button.props.children;
    const flatStyles = [surfaceElement.props.style].flat(Infinity).filter(Boolean);
    const flattened = Object.assign({}, ...flatStyles);

    expect(flattened.width).toBe(36);
    expect(flattened.height).toBe(36);
    expect(flattened.borderRadius).toBeDefined();
  });

  it('applies the "neutral" variant with chocolate styling by default', () => {
    const button = AYModalCloseButton({
      onPress: jest.fn(),
    }) as any;

    const surfaceElement = button.props.children;
    const flatStyles = [surfaceElement.props.style].flat(Infinity).filter(Boolean);
    const flattened = Object.assign({}, ...flatStyles);

    expect(flattened.backgroundColor).toBe('rgba(62, 39, 35, 0.08)');

    const iconElement = surfaceElement.props.children;
    const flatIconStyles = [iconElement.props.style].flat(Infinity).filter(Boolean);
    const flattenedIcon = Object.assign({}, ...flatIconStyles);

    expect(flattenedIcon.color).toBe(Palette.chocolateBrown);
    expect(iconElement.props.children).toBe('✕');
  });

  it('applies the "overImage" variant with translucent dark background and white icon', () => {
    const button = AYModalCloseButton({
      onPress: jest.fn(),
      variant: 'overImage',
    }) as any;

    const surfaceElement = button.props.children;
    const flatStyles = [surfaceElement.props.style].flat(Infinity).filter(Boolean);
    const flattened = Object.assign({}, ...flatStyles);

    expect(flattened.backgroundColor).toBe('rgba(31, 31, 31, 0.70)');

    const iconElement = surfaceElement.props.children;
    const flatIconStyles = [iconElement.props.style].flat(Infinity).filter(Boolean);
    const flattenedIcon = Object.assign({}, ...flatIconStyles);

    expect(flattenedIcon.color).toBe('#FFFFFF');
  });

  it('applies the "light" variant with white icon for dark sheets', () => {
    const button = AYModalCloseButton({
      onPress: jest.fn(),
      variant: 'light',
    }) as any;

    const surfaceElement = button.props.children;
    const flatStyles = [surfaceElement.props.style].flat(Infinity).filter(Boolean);
    const flattened = Object.assign({}, ...flatStyles);

    expect(flattened.backgroundColor).toBe('rgba(255, 255, 255, 0.15)');

    const iconElement = surfaceElement.props.children;
    const flatIconStyles = [iconElement.props.style].flat(Infinity).filter(Boolean);
    const flattenedIcon = Object.assign({}, ...flatIconStyles);

    expect(flattenedIcon.color).toBe('#FFFFFF');
  });

  it('supports custom accessibilityLabel and triggers onPress callback', () => {
    const mockOnPress = jest.fn();
    const button = AYModalCloseButton({
      onPress: mockOnPress,
      accessibilityLabel: 'Dismiss product customizer',
      testID: 'custom-close-id',
    }) as any;

    expect(button.props.accessibilityLabel).toBe('Dismiss product customizer');
    expect(button.props.testID).toBe('custom-close-id');
    expect(button.props.accessibilityRole).toBe('button');

    button.props.onPress();
    expect(mockOnPress).toHaveBeenCalledTimes(1);
  });

  it('supports disabled state and applies disabled styling', () => {
    const button = AYModalCloseButton({
      onPress: jest.fn(),
      disabled: true,
    }) as any;

    expect(button.props.disabled).toBe(true);

    const surfaceElement = button.props.children;
    const flatStyles = [surfaceElement.props.style].flat(Infinity).filter(Boolean);
    const flattened = Object.assign({}, ...flatStyles);

    expect(flattened.opacity).toBe(0.5);
  });
});
