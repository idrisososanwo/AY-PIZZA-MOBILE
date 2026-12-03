import { AYButton } from '../components/ui/AYButton';
import { Palette, Radius } from '../theme';

function flattenStyles(style: any): any {
  if (!style) return {};
  if (Array.isArray(style)) {
    return style.flat(Infinity).filter(Boolean).reduce((acc, curr) => Object.assign(acc, curr), {});
  }
  return style;
}

describe('AYButton Design System & Component', () => {
  it('renders with default primary variant, md size, and content-based sizing', () => {
    const tree: any = AYButton({
      title: 'Confirm Order',
      onPress: jest.fn(),
    });

    expect(tree).toBeDefined();
    expect(tree.props.accessible).toBe(true);
    expect(tree.props.accessibilityRole).toBe('button');
    expect(tree.props.accessibilityLabel).toBe('Confirm Order');

    const flattenedStyle = flattenStyles(tree.props.style);
    expect(flattenedStyle.alignSelf).toBe('flex-start');
    expect(flattenedStyle.borderRadius).toBe(Radius.button); // 10dp
    expect(flattenedStyle.minHeight).toBe(42);
    expect(flattenedStyle.backgroundColor).toBe(Palette.primaryRed);
  });

  it('renders compact size="sm" with 38dp visual height, 10dp radius, and >=44dp hitSlop', () => {
    const tree: any = AYButton({
      title: '+ Add',
      size: 'sm',
      variant: 'gold',
      onPress: jest.fn(),
    });

    const flattenedStyle = flattenStyles(tree.props.style);
    expect(flattenedStyle.minHeight).toBe(38);
    expect(flattenedStyle.borderRadius).toBe(Radius.button); // 10dp
    expect(flattenedStyle.paddingHorizontal).toBe(13);
    expect(flattenedStyle.paddingVertical).toBe(9);
    expect(flattenedStyle.backgroundColor).toBe(Palette.goldenOrange);

    // HitSlop ensures minimum 44dp touch target (38 + 6 + 6 = 50dp >= 44dp)
    expect(tree.props.hitSlop).toEqual({ top: 6, bottom: 6, left: 6, right: 6 });
  });

  it('renders large size="lg" with 48dp visual height and 12dp corner radius', () => {
    const tree: any = AYButton({
      title: 'Proceed to Checkout',
      size: 'lg',
      fullWidth: true,
      onPress: jest.fn(),
    });

    const flattenedStyle = flattenStyles(tree.props.style);
    expect(flattenedStyle.minHeight).toBe(48);
    expect(flattenedStyle.borderRadius).toBe(Radius.md); // 12dp
    expect(flattenedStyle.width).toBe('100%');
    expect(flattenedStyle.alignSelf).toBe('stretch');
  });

  it('supports warm neutral secondary variant with dark chocolate text', () => {
    const tree: any = AYButton({
      title: 'View Details',
      variant: 'secondary',
      onPress: jest.fn(),
    });

    const flattenedStyle = flattenStyles(tree.props.style);
    expect(flattenedStyle.backgroundColor).toBe('rgba(62, 39, 35, 0.08)');
    expect(flattenedStyle.borderColor).toBe('rgba(62, 39, 35, 0.12)');

    // Text child
    const textChild = tree.props.children;
    const textProps = textChild.props.children[1];
    const flattenedTextStyle = flattenStyles(textProps.props.style);
    expect(flattenedTextStyle.color).toBe(Palette.chocolateBrown);
  });

  it('supports outlined variant with red border and red text', () => {
    const tree: any = AYButton({
      title: 'Cancel / Back',
      variant: 'outline',
      onPress: jest.fn(),
    });

    const flattenedStyle = flattenStyles(tree.props.style);
    expect(flattenedStyle.backgroundColor).toBe('transparent');
    expect(flattenedStyle.borderColor).toBe(Palette.primaryRed);

    const textChild = tree.props.children;
    const textProps = textChild.props.children[1];
    const flattenedTextStyle = flattenStyles(textProps.props.style);
    expect(flattenedTextStyle.color).toBe(Palette.primaryRed);
  });

  it('supports destructive variant with warning background and red text', () => {
    const tree: any = AYButton({
      title: 'Cancel Order',
      variant: 'destructive',
      onPress: jest.fn(),
    });

    const flattenedStyle = flattenStyles(tree.props.style);
    expect(flattenedStyle.backgroundColor).toBe(Palette.statusDangerBg);

    const textChild = tree.props.children;
    const textProps = textChild.props.children[1];
    const flattenedTextStyle = flattenStyles(textProps.props.style);
    expect(flattenedTextStyle.color).toBe(Palette.primaryRed);
  });

  it('renders loading spinner and disables touch when loading is true', () => {
    const tree: any = AYButton({
      title: 'Submitting...',
      loading: true,
      onPress: jest.fn(),
    });

    expect(tree.props.disabled).toBe(true);
    expect(tree.props.accessibilityState.busy).toBe(true);
    expect(tree.props.accessibilityState.disabled).toBe(true);

    const spinner = tree.props.children;
    expect(spinner.props.size).toBe('small');
  });
});
