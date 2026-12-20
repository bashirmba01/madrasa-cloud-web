import React from 'react';
import {
  slipAlignClass,
  slipImageHeightPx,
  slipNameFontPx,
  slipHeaderLayout,
  type SlipHeaderSettingsLike,
} from '../../utils/slipHeader';

interface SlipHeaderProps {
  settings: SlipHeaderSettingsLike;
  /** School name in the slip's language. */
  name: string;
  /** Base font size (px) for the name at 100% scale. */
  baseNamePx?: number;
  /** Base height (px) for logo/custom image at 100% scale. */
  baseImagePx?: number;
  /** Max width (px) for header images. */
  maxImageWidthPx?: number;
  nameClassName?: string;
  /** Render name+logo side by side (ID cards, gate pass) instead of stacked. */
  inline?: boolean;
}

/**
 * Configurable slip header: Logo | Name | Logo + Name | Custom Image,
 * with name/image scaling and alignment from Settings.
 */
export const SlipHeader: React.FC<SlipHeaderProps> = ({
  settings,
  name,
  baseNamePx = 14,
  baseImagePx = 36,
  maxImageWidthPx = 160,
  nameClassName = '',
  inline = false,
}) => {
  const layout = slipHeaderLayout(settings);
  const nameStyle: React.CSSProperties = {
    fontSize: `${slipNameFontPx(baseNamePx, layout.nameScalePct)}px`,
    fontWeight: layout.nameBold ? 900 : 600,
    lineHeight: 1.15,
  };

  const logoImg = layout.showLogo ? (
    <img loading="lazy" decoding="async"
      src={layout.logoSrc}
      alt="School Logo"
      className="object-contain shrink-0"
      style={{
        height: `${slipImageHeightPx(baseImagePx, layout.logoScalePct)}px`,
        maxWidth: `${maxImageWidthPx}px`,
      }}
      onError={(e) => {
        (e.target as HTMLElement).style.display = 'none';
      }}
    />
  ) : null;

  const customImg = layout.showCustomImage ? (
    <img loading="lazy" decoding="async"
      src={layout.customImageSrc}
      alt="Slip Header"
      className="object-contain shrink-0"
      style={{
        height: `${slipImageHeightPx(baseImagePx, layout.imageScalePct)}px`,
        maxWidth: `${Math.round(maxImageWidthPx * 2.2)}px`,
      }}
      onError={(e) => {
        (e.target as HTMLElement).style.display = 'none';
      }}
    />
  ) : null;

  const nameEl = layout.showName ? (
    <div className={nameClassName} style={nameStyle}>
      {name}
    </div>
  ) : null;

  if (inline) {
    return (
      <div className={`flex items-center gap-2 ${layout.align === 'right' ? 'flex-row-reverse' : ''}`}>
        {customImg}
        {logoImg}
        {nameEl && <div className="flex-1 overflow-hidden">{nameEl}</div>}
      </div>
    );
  }

  return (
    <div className={`flex flex-col gap-1 ${slipAlignClass(layout.align)}`}>
      {customImg}
      {logoImg}
      {nameEl}
    </div>
  );
};
