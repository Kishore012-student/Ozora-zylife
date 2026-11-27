import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useRequirement } from './RequirementContext.jsx';
import { getLenis } from '../motion.js';
import { getAllowedPackUnits, getPackSizeUnit, cleanPackSizeForInput } from '../packaging.js';
import { img } from '../api.js';
import { CATEGORY_TONE } from '../constants.js';
import CustomSelect from './CustomSelect.jsx';

export default function RequirementTray() {
  const location = useLocation();
  const isProductsPage = location.pathname.startsWith('/products');
  const {
    items, updateItem, removeItem, trayOpen, setTrayOpen, setModalOpen, toastMsg,
    qtyPickerProduct, setQtyPickerProduct, upsertItemQty,
  } = useRequirement();

  useEffect(() => {
    const l = getLenis();
    if (trayOpen || qtyPickerProduct) l?.stop(); else l?.start();
    return () => l?.start();
  }, [trayOpen, qtyPickerProduct]);

  if (!items.length && !trayOpen && !toastMsg && !qtyPickerProduct) return null;

  const existingQty = qtyPickerProduct ? items.find(it => it.productId === qtyPickerProduct._id)?.quantity : null;
  const QTY_OPTIONS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 20, 50, 100];

  return (
    <>
      {toastMsg && <div className="req-toast" role="status">{toastMsg}</div>}

      {qtyPickerProduct && (
        <div className="req-backdrop" role="dialog" aria-modal="true" aria-label="Select Quantity" onClick={e => e.target === e.currentTarget && setQtyPickerProduct(null)}>
          <div className="qty-modal" data-lenis-prevent>
            <div className="qty-modal__head">
              <h3>Select Quantity</h3>
              <button type="button" className="qty-modal__close" onClick={() => setQtyPickerProduct(null)} aria-label="Close">×</button>
            </div>
            {qtyPickerProduct && (
              <div className="qty-modal__product">
                {qtyPickerProduct.images?.[0] ? (
                  <div className="qty-modal__thumb">
                    <img src={img(qtyPickerProduct.images[0])} alt={qtyPickerProduct.name} />
                  </div>
                ) : (
                  <div className="qty-modal__thumb req-item__thumb--empty">📦</div>
                )}
                <div className="qty-modal__product-info">
                  <strong>{qtyPickerProduct.name}</strong>
                  <p className="amuted">{[qtyPickerProduct.category, qtyPickerProduct.dosageForm, qtyPickerProduct.packSize].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
            )}
            <div className="qty-modal__list">
              {QTY_OPTIONS.map(q => (
                <button
                  key={q}
                  type="button"
                  className={`qty-row ${existingQty === q ? 'is-selected' : ''}`}
                  onClick={() => upsertItemQty(qtyPickerProduct, q)}
                >
                  <span>{q}</span>
                  <span className="qty-row__radio" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {items.length > 0 && !trayOpen && isProductsPage && (
        <button
          type="button"
          className="req-fab"
          onClick={() => setTrayOpen(true)}
          aria-label={`Open Pharmacy Requirement List (${items.length} items)`}
        >
          <span>Requirement List</span>
          <span className="req-fab__badge">{items.length}</span>
        </button>
      )}

      {trayOpen && (
        <div className="req-backdrop" role="dialog" aria-modal="true" aria-label="Pharmacy Requirement List" onClick={e => e.target === e.currentTarget && setTrayOpen(false)}>
          <aside className="req-drawer">
            <div className="req-drawer__head">
              <div>
                <h2>Pharmacy Requirement List</h2>
                <p className="amuted">{items.length} of 30 max items</p>
              </div>
              <button type="button" className="btn" onClick={() => setTrayOpen(false)}>Close</button>
            </div>

            <div className="req-drawer__body" data-lenis-prevent>
              {items.length === 0 ? (
                <p className="amuted">Your requirement list is empty. Browse products to add items.</p>
              ) : (
                items.map((it, idx) => (
                  <div key={`${it.productId}-${idx}`} className="req-item">
                    <div className="req-item__header">
                      {it.image ? (
                        <div className="req-item__thumb">
                          <img src={img(it.image)} alt={it.productName} loading="lazy" />
                        </div>
                      ) : (
                        <div className="req-item__thumb req-item__thumb--empty">
                          <span>📦</span>
                        </div>
                      )}
                      <div className="req-item__info">
                        <div className="req-item__top">
                          <strong className="req-item__name">{it.productName}</strong>
                          <button type="button" className="req-item__rm" onClick={() => removeItem(idx)} aria-label="Remove item">×</button>
                        </div>
                        <div className="req-item__meta">
                          <span className={`tag tag--${CATEGORY_TONE[it.category] || 'allo'}`}>{it.category}</span>
                          <span>{[it.productForm, it.strength || it.potency || it.variantSize].filter(Boolean).join(' · ')}</span>
                        </div>
                      </div>
                    </div>

                    <div className="req-item__grid">

                      <label className="fld">
                        <span>Pack Unit</span>
                        {(() => {
                          const allowed = getAllowedPackUnits(it.productForm, it.packConfigurations);
                          const currentUnit = allowed.includes(it.packUnit) ? it.packUnit : (allowed[0] || 'Strip');
                          return (
                            <CustomSelect
                              value={currentUnit}
                              onChange={e => updateItem(idx, { packUnit: e.target.value })}
                              options={allowed}
                              size="sm"
                              ariaLabel="Pack Unit"
                            />
                          );
                        })()}
                      </label>

                      <label className="fld">
                        <span>Pack Size</span>
                        {(() => {
                          const pu = getPackSizeUnit(it.productForm, it.packUnit);
                          return (
                            <div className="req-unit-inp">
                              <input
                                inputMode="decimal"
                                value={cleanPackSizeForInput(it.packSize, pu)}
                                onChange={e => {
                                  const v = e.target.value.replace(/[^\d.xX*\s]/g, '');
                                  updateItem(idx, { packSize: v ? `${v.trim()} ${pu}` : '' });
                                }}
                                placeholder="e.g. 100"
                                maxLength={30}
                              />
                              <span className="req-unit-inp__tag">{pu}</span>
                            </div>
                          );
                        })()}
                      </label>

                      <label className="fld">
                        <span>Quantity</span>
                        <input
                          type="number"
                          min={1}
                          max={1000000}
                          step={1}
                          value={it.quantity}
                          onChange={e => updateItem(idx, { quantity: Math.max(1, parseInt(e.target.value, 10) || 1) })}
                        />
                      </label>
                    </div>

                    <label className="fld" style={{ marginTop: '0.5rem' }}>
                      <span>Item Notes (optional)</span>
                      <input value={it.notes} onChange={e => updateItem(idx, { notes: e.target.value })} placeholder="Batch or packaging note" maxLength={500} />
                    </label>
                  </div>
                ))
              )}
            </div>

            {items.length > 0 && (
              <div className="req-drawer__foot">
                <button
                  type="button"
                  className="btn btn--solid"
                  style={{ width: '100%' }}
                  onClick={() => { setTrayOpen(false); setModalOpen(true); }}
                >
                  Proceed to Pharmacy Details <span className="arr">→</span>
                </button>
              </div>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
