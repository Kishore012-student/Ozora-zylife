import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { CATEGORIES } from '../constants.js';
import { getDefaultPackUnit, getAllowedPackUnits, FORM_PACKAGING } from '../packaging.js';

const STORAGE_KEY = 'ozaro_req_draft';
const ReqCtx = createContext(null);

function sanitizeDraftItem(it) {
  if (!it) return null;
  const form = it.productForm || it.dosageForm || 'Other';
  const conf = FORM_PACKAGING[form] || FORM_PACKAGING.Other;
  const allowed = getAllowedPackUnits(form, it.packConfigurations);
  let packUnit = it.packUnit;
  if (!packUnit || !allowed.includes(packUnit)) {
    packUnit = conf.defaultUnit || allowed[0] || 'Strip';
  }
  return { ...it, packUnit };
}

function loadDraft() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.map(sanitizeDraftItem).filter(Boolean);
  } catch {
    return [];
  }
}

export function RequirementProvider({ children }) {
  const [items, setItems] = useState(loadDraft);
  const [trayOpen, setTrayOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [qtyPickerProduct, setQtyPickerProduct] = useState(null);

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(items)); } catch { /* ignore */ }
  }, [items]);

  const addItem = useCallback((product, config = {}) => {
    if (!product || !CATEGORIES.includes(product.category)) return false;
    const form = config.productForm || product.dosageForm || 'Other';
    const conf = FORM_PACKAGING[form] || FORM_PACKAGING.Other;
    const allowed = getAllowedPackUnits(form, product.packConfigurations);

    let resolvedPackUnit = config.packUnit || getDefaultPackUnit(product);
    if (!allowed.includes(resolvedPackUnit)) {
      resolvedPackUnit = conf.defaultUnit || allowed[0] || 'Strip';
    }
    const resolvedPackSize = config.packSize || product.packConfigurations?.[0]?.packSize || product.packSize || 'Standard';

    const nextItem = {
      productId: product._id,
      productName: product.name,
      image: (product.images && product.images[0]) || product.image || '',
      category: product.category,
      productForm: form,
      strength: product.category === 'Allopathy' ? (config.strength || product.availableStrengths?.[0] || product.strength || '') : '',
      potency: product.category === 'Homeopathy' ? (config.potency || product.availablePotencies?.[0] || product.potency || '') : '',
      variant: product.category === 'Personal Care' ? (config.variant || product.availableVariants?.[0] || product.variant || '') : '',
      variantSize: product.category === 'Personal Care' ? (config.variantSize || product.availableVariantSizes?.[0] || product.packSize || '') : '',
      packUnit: resolvedPackUnit,
      packSize: resolvedPackSize,
      quantity: Math.max(1, parseInt(config.quantity, 10) || 1),
      notes: config.notes || '',
      packConfigurations: product.packConfigurations || [],
      availableStrengths: product.availableStrengths || [],
      availablePotencies: product.availablePotencies || [],
      availableVariants: product.availableVariants || [],
      availableVariantSizes: product.availableVariantSizes || [],
    };
    setItems(prev => {
      if (prev.length >= 30) return prev;
      return [...prev, nextItem];
    });
    setToastMsg(`✓ ${product.name} added to requirement list`);
    setTimeout(() => setToastMsg(''), 2400);
    return true;
  }, []);

  const updateItem = useCallback((index, patch) => {
    setItems(prev => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  }, []);

  const removeItem = useCallback((index) => {
    setItems(prev => prev.filter((_, i) => i !== index));
  }, []);

  const clearItems = useCallback(() => {
    setItems([]);
  }, []);

  const upsertItemQty = useCallback((product, qty) => {
    const idx = items.findIndex(it => it.productId === product._id);
    if (idx >= 0) {
      updateItem(idx, { quantity: qty });
      setToastMsg(`✓ ${product.name} updated (Qty: ${qty})`);
      setTimeout(() => setToastMsg(''), 2400);
    } else {
      addItem(product, { quantity: qty });
    }
    setQtyPickerProduct(null);
  }, [items, updateItem, addItem]);

  return (
    <ReqCtx.Provider value={{
      items, addItem, updateItem, removeItem, clearItems,
      trayOpen, setTrayOpen, modalOpen, setModalOpen, toastMsg,
      qtyPickerProduct, setQtyPickerProduct, upsertItemQty,
    }}>
      {children}
    </ReqCtx.Provider>
  );
}

export const useRequirement = () => useContext(ReqCtx);
