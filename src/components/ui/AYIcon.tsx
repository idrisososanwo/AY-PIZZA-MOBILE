import React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { Palette } from '../../theme';

export type AYIconName =
  | 'home'
  | 'restaurant_menu'
  | 'receipt_long'
  | 'person'
  | 'explore'
  | 'arrow_back'
  | 'arrow_forward'
  | 'chevron_right'
  | 'close'
  | 'add'
  | 'remove'
  | 'search'
  | 'search_off'
  | 'menu'
  | 'shopping_bag'
  | 'local_pizza'
  | 'tune'
  | 'contrast'
  | 'radio_button_checked'
  | 'radio_button_unchecked'
  | 'check'
  | 'check_circle'
  | 'edit'
  | 'delete_outline'
  | 'delete_forever'
  | 'block'
  | 'local_shipping'
  | 'storefront'
  | 'location_on'
  | 'my_location'
  | 'near_me'
  | 'inventory_2'
  | 'menu_book'
  | 'lock'
  | 'lock_reset'
  | 'logout'
  | 'verified'
  | 'verified_user'
  | 'hourglass_top'
  | 'sync'
  | 'info'
  | 'error_outline'
  | 'visibility'
  | 'visibility_off'
  | 'notifications'
  | 'credit_card'
  | 'account_balance'
  | 'dialpad'
  | 'mail'
  | 'call'
  | 'support_agent'
  | 'send'
  | 'description'
  | 'picture_as_pdf'
  | 'share';

export interface AYIconProps {
  name: AYIconName;
  size?: number;
  color?: string;
  strokeWidth?: number;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * Reusable outline SVG icon primitive built strictly on installed `react-native-svg` (15.16.0).
 * Replaces Stitch Material Symbols Outlined webfont ligatures with offline-safe 24x24 vector paths.
 */
export const AYIcon: React.FC<AYIconProps> = ({
  name,
  size = 20,
  color = Palette.chocolateBrown,
  strokeWidth = 2,
  accessibilityLabel,
  style,
  testID,
}) => {
  const strokeProps = {
    stroke: color,
    strokeWidth,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    fill: 'none' as const,
  };

  const renderGlyph = () => {
    switch (name) {
      case 'home':
        return (
          <>
            <Path d="M3 10.5L12 3l9 7.5" {...strokeProps} />
            <Path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" {...strokeProps} />
          </>
        );
      case 'restaurant_menu':
        return (
          <>
            <Path d="M4 3v7a3 3 0 0 0 3 3h1v8" {...strokeProps} />
            <Path d="M7 3v5" {...strokeProps} />
            <Path d="M10 3v7a3 3 0 0 1-3 3" {...strokeProps} />
            <Path d="M17 3v18" {...strokeProps} />
            <Path d="M17 3c2.5 2 3 5.5 1.5 8H17" {...strokeProps} />
          </>
        );
      case 'receipt_long':
      case 'description':
        return (
          <>
            <Path d="M6 3h12a1 1 0 0 1 1 1v17l-2.5-1.5L14 21l-2-1.5L10 21l-2.5-1.5L5 21V4a1 1 0 0 1 1-1z" {...strokeProps} />
            <Line x1="8" y1="8" x2="16" y2="8" {...strokeProps} />
            <Line x1="8" y1="12" x2="16" y2="12" {...strokeProps} />
            <Line x1="8" y1="16" x2="13" y2="16" {...strokeProps} />
          </>
        );
      case 'person':
        return (
          <>
            <Circle cx="12" cy="8" r="4" {...strokeProps} />
            <Path d="M4 20c0-3.5 3.6-6 8-6s8 2.5 8 6" {...strokeProps} />
          </>
        );
      case 'explore':
        return (
          <>
            <Circle cx="12" cy="12" r="9" {...strokeProps} />
            <Path d="M14.8 9.2l-1.6 4-4 1.6 1.6-4 4-1.6z" {...strokeProps} />
          </>
        );
      case 'arrow_back':
        return (
          <>
            <Line x1="19" y1="12" x2="5" y2="12" {...strokeProps} />
            <Path d="M11 18l-6-6 6-6" {...strokeProps} />
          </>
        );
      case 'arrow_forward':
        return (
          <>
            <Line x1="5" y1="12" x2="19" y2="12" {...strokeProps} />
            <Path d="M13 6l6 6-6 6" {...strokeProps} />
          </>
        );
      case 'chevron_right':
        return <Path d="M9 6l6 6-6 6" {...strokeProps} />;
      case 'close':
        return (
          <>
            <Line x1="6" y1="6" x2="18" y2="18" {...strokeProps} />
            <Line x1="18" y1="6" x2="6" y2="18" {...strokeProps} />
          </>
        );
      case 'add':
        return (
          <>
            <Line x1="12" y1="5" x2="12" y2="19" {...strokeProps} />
            <Line x1="5" y1="12" x2="19" y2="12" {...strokeProps} />
          </>
        );
      case 'remove':
        return <Line x1="5" y1="12" x2="19" y2="12" {...strokeProps} />;
      case 'search':
        return (
          <>
            <Circle cx="11" cy="11" r="7" {...strokeProps} />
            <Line x1="16.5" y1="16.5" x2="21" y2="21" {...strokeProps} />
          </>
        );
      case 'search_off':
        return (
          <>
            <Circle cx="11" cy="11" r="7" {...strokeProps} />
            <Line x1="16.5" y1="16.5" x2="21" y2="21" {...strokeProps} />
            <Line x1="3" y1="3" x2="21" y2="21" {...strokeProps} />
          </>
        );
      case 'menu':
        return (
          <>
            <Line x1="4" y1="7" x2="20" y2="7" {...strokeProps} />
            <Line x1="4" y1="12" x2="20" y2="12" {...strokeProps} />
            <Line x1="4" y1="17" x2="20" y2="17" {...strokeProps} />
          </>
        );
      case 'shopping_bag':
        return (
          <>
            <Path d="M6 8h12l1 12H5L6 8z" {...strokeProps} />
            <Path d="M9 8V6a3 3 0 0 1 6 0v2" {...strokeProps} />
          </>
        );
      case 'local_pizza':
        return (
          <>
            <Path d="M12 3L3 9l9 12 9-12-9-6z" {...strokeProps} />
            <Path d="M5.5 7.5a11 11 0 0 1 13 0" {...strokeProps} />
            <Circle cx="10.5" cy="12" r="1" fill={color} />
            <Circle cx="13.5" cy="14" r="1" fill={color} />
          </>
        );
      case 'tune':
        return (
          <>
            <Line x1="4" y1="6" x2="14" y2="6" {...strokeProps} />
            <Line x1="18" y1="6" x2="20" y2="6" {...strokeProps} />
            <Circle cx="16" cy="6" r="2" {...strokeProps} />
            <Line x1="4" y1="12" x2="7" y2="12" {...strokeProps} />
            <Line x1="11" y1="12" x2="20" y2="12" {...strokeProps} />
            <Circle cx="9" cy="12" r="2" {...strokeProps} />
            <Line x1="4" y1="18" x2="13" y2="18" {...strokeProps} />
            <Line x1="17" y1="18" x2="20" y2="18" {...strokeProps} />
            <Circle cx="15" cy="18" r="2" {...strokeProps} />
          </>
        );
      case 'contrast':
        return (
          <>
            <Circle cx="12" cy="12" r="9" {...strokeProps} />
            <Path d="M12 3a9 9 0 0 1 0 18z" fill={color} />
          </>
        );
      case 'radio_button_checked':
        return (
          <>
            <Circle cx="12" cy="12" r="9" {...strokeProps} />
            <Circle cx="12" cy="12" r="4.5" fill={color} />
          </>
        );
      case 'radio_button_unchecked':
        return <Circle cx="12" cy="12" r="9" {...strokeProps} />;
      case 'check':
        return <Path d="M5 12.5l4.5 4.5L19 7" {...strokeProps} />;
      case 'check_circle':
      case 'verified':
        return (
          <>
            <Circle cx="12" cy="12" r="9" {...strokeProps} />
            <Path d="M8.5 12.5l2.5 2.5 4.5-5" {...strokeProps} />
          </>
        );
      case 'edit':
        return (
          <>
            <Path d="M4 20h4l10.5-10.5a2 2 0 0 0-4-4L4 16v4z" {...strokeProps} />
            <Line x1="13.5" y1="6.5" x2="17.5" y2="10.5" {...strokeProps} />
          </>
        );
      case 'delete_outline':
      case 'delete_forever':
        return (
          <>
            <Path d="M5 7h14" {...strokeProps} />
            <Path d="M9 7V4h6v3" {...strokeProps} />
            <Path d="M7 7l1 13h8l1-13" {...strokeProps} />
            <Line x1="10" y1="11" x2="10" y2="16" {...strokeProps} />
            <Line x1="14" y1="11" x2="14" y2="16" {...strokeProps} />
          </>
        );
      case 'block':
        return (
          <>
            <Circle cx="12" cy="12" r="9" {...strokeProps} />
            <Line x1="5.7" y1="5.7" x2="18.3" y2="18.3" {...strokeProps} />
          </>
        );
      case 'local_shipping':
        return (
          <>
            <Rect x="2" y="6" width="12" height="10" rx="1" {...strokeProps} />
            <Path d="M14 9h4l3 3v4h-7V9z" {...strokeProps} />
            <Circle cx="6.5" cy="17.5" r="2" {...strokeProps} />
            <Circle cx="17.5" cy="17.5" r="2" {...strokeProps} />
          </>
        );
      case 'storefront':
        return (
          <>
            <Path d="M4 9V5h16v4" {...strokeProps} />
            <Path d="M3 9h18l-1.5 3a2.5 2.5 0 0 1-4.5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-4.5 0L3 9z" {...strokeProps} />
            <Path d="M5 12v8h14v-8" {...strokeProps} />
            <Path d="M10 20v-5h4v5" {...strokeProps} />
          </>
        );
      case 'location_on':
        return (
          <>
            <Path d="M12 21s-6-5.7-6-10.5a6 6 0 1 1 12 0C18 15.3 12 21 12 21z" {...strokeProps} />
            <Circle cx="12" cy="10.5" r="2.2" {...strokeProps} />
          </>
        );
      case 'my_location':
        return (
          <>
            <Circle cx="12" cy="12" r="6" {...strokeProps} />
            <Circle cx="12" cy="12" r="2" fill={color} />
            <Line x1="12" y1="2" x2="12" y2="5" {...strokeProps} />
            <Line x1="12" y1="19" x2="12" y2="22" {...strokeProps} />
            <Line x1="2" y1="12" x2="5" y2="12" {...strokeProps} />
            <Line x1="19" y1="12" x2="22" y2="12" {...strokeProps} />
          </>
        );
      case 'near_me':
        return <Path d="M20 4L3 11l7 2 2 7 8-16z" {...strokeProps} />;
      case 'inventory_2':
        return (
          <>
            <Rect x="3" y="4" width="18" height="4" rx="1" {...strokeProps} />
            <Path d="M5 8v11a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8" {...strokeProps} />
            <Line x1="10" y1="12" x2="14" y2="12" {...strokeProps} />
          </>
        );
      case 'menu_book':
        return (
          <>
            <Path d="M3 6a3 3 0 0 1 3-3h6v17H6a3 3 0 0 0-3 3V6z" {...strokeProps} />
            <Path d="M21 6a3 3 0 0 0-3-3h-6v17h6a3 3 0 0 1 3 3V6z" {...strokeProps} />
          </>
        );
      case 'lock':
      case 'lock_reset':
        return (
          <>
            <Rect x="5" y="10" width="14" height="10" rx="2" {...strokeProps} />
            <Path d="M8 10V7a4 4 0 0 1 8 0v3" {...strokeProps} />
            <Circle cx="12" cy="15" r="1" fill={color} />
          </>
        );
      case 'logout':
        return (
          <>
            <Path d="M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5" {...strokeProps} />
            <Path d="M15 8l5 4-5 4" {...strokeProps} />
            <Line x1="9" y1="12" x2="20" y2="12" {...strokeProps} />
          </>
        );
      case 'verified_user':
        return (
          <>
            <Path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z" {...strokeProps} />
            <Path d="M9 12l2 2 4-4" {...strokeProps} />
          </>
        );
      case 'hourglass_top':
        return (
          <>
            <Line x1="6" y1="4" x2="18" y2="4" {...strokeProps} />
            <Line x1="6" y1="20" x2="18" y2="20" {...strokeProps} />
            <Path d="M8 4v4l4 4-4 4v4" {...strokeProps} />
            <Path d="M16 4v4l-4 4 4 4v4" {...strokeProps} />
          </>
        );
      case 'sync':
        return (
          <>
            <Path d="M20 7a8 8 0 0 0-13.7-2.5L4 7" {...strokeProps} />
            <Path d="M4 3v4h4" {...strokeProps} />
            <Path d="M4 17a8 8 0 0 0 13.7 2.5L20 17" {...strokeProps} />
            <Path d="M20 21v-4h-4" {...strokeProps} />
          </>
        );
      case 'info':
        return (
          <>
            <Circle cx="12" cy="12" r="9" {...strokeProps} />
            <Line x1="12" y1="11" x2="12" y2="16" {...strokeProps} />
            <Circle cx="12" cy="8" r="0.8" fill={color} />
          </>
        );
      case 'error_outline':
        return (
          <>
            <Circle cx="12" cy="12" r="9" {...strokeProps} />
            <Line x1="12" y1="8" x2="12" y2="13" {...strokeProps} />
            <Circle cx="12" cy="16.5" r="0.8" fill={color} />
          </>
        );
      case 'visibility':
        return (
          <>
            <Path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z" {...strokeProps} />
            <Circle cx="12" cy="12" r="3" {...strokeProps} />
          </>
        );
      case 'visibility_off':
        return (
          <>
            <Path d="M17.9 17.9A10 10 0 0 1 12 19c-7 0-11-7-11-7a18 18 0 0 1 5-5.8M9.9 4.2A9 9 0 0 1 12 4c7 0 11 8 11 8a18 18 0 0 1-2.2 3.2" {...strokeProps} />
            <Line x1="2" y1="2" x2="22" y2="22" {...strokeProps} />
          </>
        );
      case 'notifications':
        return (
          <>
            <Path d="M6 9a6 6 0 1 1 12 0c0 4 1.5 6 2 7H4c.5-1 2-3 2-7z" {...strokeProps} />
            <Path d="M10 19a2 2 0 0 0 4 0" {...strokeProps} />
          </>
        );
      case 'credit_card':
        return (
          <>
            <Rect x="3" y="5" width="18" height="14" rx="2" {...strokeProps} />
            <Line x1="3" y1="10" x2="21" y2="10" {...strokeProps} />
            <Line x1="7" y1="15" x2="11" y2="15" {...strokeProps} />
          </>
        );
      case 'account_balance':
        return (
          <>
            <Path d="M3 8l9-5 9 5H3z" {...strokeProps} />
            <Line x1="6" y1="11" x2="6" y2="17" {...strokeProps} />
            <Line x1="12" y1="11" x2="12" y2="17" {...strokeProps} />
            <Line x1="18" y1="11" x2="18" y2="17" {...strokeProps} />
            <Line x1="3" y1="20" x2="21" y2="20" {...strokeProps} />
          </>
        );
      case 'dialpad':
        return (
          <>
            <Circle cx="7" cy="6" r="1.3" fill={color} />
            <Circle cx="12" cy="6" r="1.3" fill={color} />
            <Circle cx="17" cy="6" r="1.3" fill={color} />
            <Circle cx="7" cy="11.5" r="1.3" fill={color} />
            <Circle cx="12" cy="11.5" r="1.3" fill={color} />
            <Circle cx="17" cy="11.5" r="1.3" fill={color} />
            <Circle cx="12" cy="17" r="1.3" fill={color} />
          </>
        );
      case 'mail':
        return (
          <>
            <Rect x="3" y="5" width="18" height="14" rx="2" {...strokeProps} />
            <Path d="M4 7l8 6 8-6" {...strokeProps} />
          </>
        );
      case 'call':
        return (
          <Path
            d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2z"
            {...strokeProps}
          />
        );
      case 'support_agent':
        return (
          <>
            <Path d="M4 12a8 8 0 0 1 16 0" {...strokeProps} />
            <Rect x="3" y="12" width="3" height="5" rx="1" {...strokeProps} />
            <Rect x="18" y="12" width="3" height="5" rx="1" {...strokeProps} />
            <Path d="M19 17v1a3 3 0 0 1-3 3h-3" {...strokeProps} />
          </>
        );
      case 'send':
        return (
          <>
            <Path d="M21 3L10 14" {...strokeProps} />
            <Path d="M21 3l-7 18-4-7-7-4 18-7z" {...strokeProps} />
          </>
        );
      case 'picture_as_pdf':
        return (
          <>
            <Path d="M6 3h9l4 4v14H6V3z" {...strokeProps} />
            <Path d="M15 3v4h4" {...strokeProps} />
            <Line x1="9" y1="13" x2="15" y2="13" {...strokeProps} />
            <Line x1="9" y1="17" x2="13" y2="17" {...strokeProps} />
          </>
        );
      case 'share':
        return (
          <>
            <Circle cx="18" cy="5" r="2.5" {...strokeProps} />
            <Circle cx="6" cy="12" r="2.5" {...strokeProps} />
            <Circle cx="18" cy="19" r="2.5" {...strokeProps} />
            <Line x1="8.2" y1="10.8" x2="15.8" y2="6.2" {...strokeProps} />
            <Line x1="8.2" y1="13.2" x2="15.8" y2="17.8" {...strokeProps} />
          </>
        );
      default:
        return <Circle cx="12" cy="12" r="8" {...strokeProps} />;
    }
  };

  return (
    <View
      style={[{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }, style]}
      accessible={Boolean(accessibilityLabel)}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={!accessibilityLabel}
      importantForAccessibility={accessibilityLabel ? 'yes' : 'no-hide-descendants'}
      testID={testID}
    >
      <Svg width={size} height={size} viewBox="0 0 24 24">
        {renderGlyph()}
      </Svg>
    </View>
  );
};
