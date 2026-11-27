import { PACK_UNITS } from './constants.js';

export const FORM_PACKAGING = {
  // Oral Solids
  Tablet: {
    defaultUnit: 'Strip',
    allowedUnits: ['Strip', 'Blister Pack', 'Box / Carton'],
    sizeUnit: 'Tabs',
    placeholder: 'e.g. 10',
  },
  Capsule: {
    defaultUnit: 'Strip',
    allowedUnits: ['Strip', 'Blister Pack', 'Box / Carton'],
    sizeUnit: 'Caps',
    placeholder: 'e.g. 10',
  },
  'Trituration Tablet': {
    defaultUnit: 'Bottle',
    allowedUnits: ['Bottle', 'Jar', 'Box / Carton'],
    sizeUnit: 'Tabs',
    placeholder: 'e.g. 100',
  },

  // Oral & Topical Liquids
  Syrup: {
    defaultUnit: 'Bottle',
    allowedUnits: ['Bottle', 'Box / Carton'],
    sizeUnit: 'ml',
    placeholder: 'e.g. 100',
  },
  Suspension: {
    defaultUnit: 'Bottle',
    allowedUnits: ['Bottle', 'Box / Carton'],
    sizeUnit: 'ml',
    placeholder: 'e.g. 100',
  },
  Drops: {
    defaultUnit: 'Bottle',
    allowedUnits: ['Bottle', 'Box / Carton', 'Vial / Ampoule'],
    sizeUnit: 'ml',
    placeholder: 'e.g. 15',
  },
  Dilution: {
    defaultUnit: 'Bottle',
    allowedUnits: ['Bottle', 'Box / Carton'],
    sizeUnit: 'ml',
    placeholder: 'e.g. 30',
  },
  'Mother Tincture': {
    defaultUnit: 'Bottle',
    allowedUnits: ['Bottle', 'Box / Carton'],
    sizeUnit: 'ml',
    placeholder: 'e.g. 30',
  },
  Oil: {
    defaultUnit: 'Bottle',
    allowedUnits: ['Bottle', 'Box / Carton'],
    sizeUnit: 'ml',
    placeholder: 'e.g. 100',
  },

  // Personal Care Liquids & Wash
  Shampoo: {
    defaultUnit: 'Bottle',
    allowedUnits: ['Bottle', 'Tube', 'Box / Carton'],
    sizeUnit: 'ml',
    placeholder: 'e.g. 200',
  },
  Lotion: {
    defaultUnit: 'Bottle',
    allowedUnits: ['Bottle', 'Tube', 'Box / Carton'],
    sizeUnit: 'ml',
    placeholder: 'e.g. 100',
  },
  'Face Wash': {
    defaultUnit: 'Tube',
    allowedUnits: ['Tube', 'Bottle', 'Box / Carton'],
    sizeUnit: 'ml',
    placeholder: 'e.g. 100',
  },
  Serum: {
    defaultUnit: 'Bottle',
    allowedUnits: ['Bottle', 'Box / Carton'],
    sizeUnit: 'ml',
    placeholder: 'e.g. 100',
  },

  // Semisolids / Ointments / Creams
  Cream: {
    defaultUnit: 'Tube',
    allowedUnits: ['Tube', 'Jar', 'Box / Carton'],
    sizeUnit: 'g',
    placeholder: 'e.g. 50',
  },
  Ointment: {
    defaultUnit: 'Tube',
    allowedUnits: ['Tube', 'Jar', 'Box / Carton'],
    sizeUnit: 'g',
    placeholder: 'e.g. 30',
  },
  Gel: {
    defaultUnit: 'Tube',
    allowedUnits: ['Tube', 'Jar', 'Box / Carton'],
    sizeUnit: 'g',
    placeholder: 'e.g. 30',
  },

  // Soaps & Bars
  Soap: {
    defaultUnit: 'Bar / Piece',
    allowedUnits: ['Bar / Piece', 'Box / Carton'],
    sizeUnit: 'g',
    placeholder: 'e.g. 75',
  },

  // Powders & Globules
  Powder: {
    defaultUnit: 'Bottle',
    allowedUnits: ['Bottle', 'Jar', 'Box / Carton'],
    sizeUnit: 'g',
    placeholder: 'e.g. 100',
  },
  Globules: {
    defaultUnit: 'Bottle',
    allowedUnits: ['Bottle', 'Jar', 'Box / Carton'],
    sizeUnit: 'g',
    placeholder: 'e.g. 25',
  },

  // Injections
  Injection: {
    defaultUnit: 'Vial / Ampoule',
    allowedUnits: ['Vial / Ampoule', 'Box / Carton'],
    sizeUnit: 'ml',
    placeholder: 'e.g. 2',
  },

  // Fallback
  Other: {
    defaultUnit: 'Box / Carton',
    allowedUnits: ['Box / Carton', 'Bottle', 'Strip', 'Tube', 'Unit / Nos'],
    sizeUnit: 'Nos',
    placeholder: 'e.g. 1',
  },
};

/**
 * Determine the pack unit options allowed for this product form
 */
export function getAllowedPackUnits(productForm, packConfigurations) {
  const conf = FORM_PACKAGING[productForm] || FORM_PACKAGING.Other;
  const standardAllowed = conf.allowedUnits || ['Box / Carton', 'Strip', 'Bottle'];

  if (Array.isArray(packConfigurations) && packConfigurations.length > 0) {
    const list = [...new Set(packConfigurations.map(c => c.packUnit).filter(Boolean))]
      .filter(u => standardAllowed.includes(u));
    if (list.length > 0) return list;
  }
  return standardAllowed;
}

/**
 * Intelligently pick default pack unit based on product form and packSize string
 */
export function getDefaultPackUnit(product) {
  const form = product?.dosageForm || product?.productForm || 'Other';
  const conf = FORM_PACKAGING[form] || FORM_PACKAGING.Other;
  const allowed = conf.allowedUnits || ['Box / Carton'];

  if (product?.packConfigurations?.[0]?.packUnit && allowed.includes(product.packConfigurations[0].packUnit)) {
    return product.packConfigurations[0].packUnit;
  }

  const lowerSize = String(product?.packSize || '').toLowerCase();

  // If the product packSize text explicitly specifies a valid pack unit
  if (lowerSize.includes('strip') && allowed.includes('Strip')) return 'Strip';
  if (lowerSize.includes('blister') && allowed.includes('Blister Pack')) return 'Blister Pack';
  if ((lowerSize.includes('box') || lowerSize.includes('carton')) && allowed.includes('Box / Carton')) return 'Box / Carton';
  if (lowerSize.includes('tube') && allowed.includes('Tube')) return 'Tube';
  if (lowerSize.includes('bottle') && allowed.includes('Bottle')) return 'Bottle';
  if (lowerSize.includes('jar') && allowed.includes('Jar')) return 'Jar';
  if ((lowerSize.includes('vial') || lowerSize.includes('ampoule')) && allowed.includes('Vial / Ampoule')) return 'Vial / Ampoule';
  if ((lowerSize.includes('bar') || lowerSize.includes('soap') || lowerSize.includes('piece')) && allowed.includes('Bar / Piece')) return 'Bar / Piece';

  return conf.defaultUnit || allowed[0] || 'Box / Carton';
}

/**
 * Compute the pack size measurement unit badge (e.g. 'Tabs', 'Caps', 'ml', 'g')
 */
export function getPackSizeUnit(productForm, packUnit) {
  if (productForm === 'Tablet' || productForm === 'Trituration Tablet') {
    return 'Tabs';
  }
  if (productForm === 'Capsule') {
    return 'Caps';
  }
  if (['Shampoo', 'Syrup', 'Suspension', 'Drops', 'Dilution', 'Mother Tincture', 'Oil', 'Lotion', 'Face Wash', 'Serum'].includes(productForm)) {
    return 'ml';
  }
  if (['Cream', 'Ointment', 'Gel', 'Powder', 'Globules', 'Soap'].includes(productForm)) {
    return 'g';
  }
  if (productForm === 'Injection') {
    return packUnit === 'Vial / Ampoule' ? 'ml' : 'Units';
  }

  // Fallback by packUnit only if productForm is Other
  if (packUnit === 'Bottle') return 'ml';
  if (packUnit === 'Strip' || packUnit === 'Blister Pack') return 'Tabs';
  if (packUnit === 'Tube' || packUnit === 'Jar' || packUnit === 'Bar / Piece') return 'g';
  const conf = FORM_PACKAGING[productForm] || FORM_PACKAGING.Other;
  return conf.sizeUnit || 'Nos';
}

/**
 * Clean the raw packSize string for display in the numerical text input,
 * stripping bracket wrappers and duplicated units.
 */
export function cleanPackSizeForInput(val, badge) {
  if (!val) return '';
  let str = String(val).trim().replace(/^\[|\]$/g, '').trim();
  const pattern = new RegExp(`\\s*(${badge}|ml|l|g|gm|mg|tabs|tab|tablets|caps|cap|capsules|nos|units|pieces|strips|strip|bottles|bottle)\\s*$`, 'i');
  return str.replace(pattern, '').trim();
}
