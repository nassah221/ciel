import { Box, useTheme } from '@mui/material';
import { glassSurfaceSx } from '../theme/glassSurface.js';

export { glassSurfaceSx };

const GlassSurface = ({
  ref,
  tier = 'sheet',
  sheen,
  shadow,
  reducedBg,
  reducedShadow,
  contrastBorder,
  borderColor,
  useSheetBlur,
  sx,
  ...props
}) => {
  const tok = useTheme().tokens;
  const baseSx = glassSurfaceSx(tok, tier, {
    sheen,
    shadow,
    reducedBg,
    reducedShadow,
    contrastBorder,
    borderColor,
    useSheetBlur,
  });

  return <Box ref={ref} sx={[baseSx, ...(Array.isArray(sx) ? sx : sx ? [sx] : [])]} {...props} />;
};

export default GlassSurface;
