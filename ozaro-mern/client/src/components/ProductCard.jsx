import React from 'react';
import { TLink } from '../site.jsx';
import { img } from '../api.js';
import { CATEGORIES, CATEGORY_TONE } from '../constants.js';
import { useRequirement } from './RequirementContext.jsx';

export default function ProductCard({ p, className = '', badge = null }) {
  const cover = p.images?.[0];
  const req = useRequirement();
  const canAdd = CATEGORIES.includes(p.category);
  const existing = req?.items?.find(it => it.productId === p._id);
  return (
    <article className={`pcard ${className}`}>
      <TLink to={`/products/${p.slug}`} className="pcard__link" data-cursor="View" aria-label={`View details of ${p.name}`}>
        <div className="pcard__img">
          {cover ? <img src={img(cover)} alt={p.name} loading="lazy" /> : <div className="pcard__ph" aria-hidden="true"><span className="dot" /></div>}
          <span className={`tag tag--${CATEGORY_TONE[p.category] || 'allo'}`}>{p.category}</span>
          {badge && (
            <span className="pcard__badge">
              <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                <path d="M12 2.4l2.95 5.98 6.6.96-4.78 4.66 1.13 6.57L12 17.47l-5.9 3.1 1.13-6.57L2.45 9.34l6.6-.96L12 2.4z" />
              </svg>
              {badge}
            </span>
          )}
        </div>
        <div className="pcard__body">
          <h3 className="pcard__name">{p.name}</h3>
          <p className="pcard__meta">{[p.dosageForm, p.packSize].filter(Boolean).join(' · ')}</p>
          <span className="pcard__cta">View Details <span className="arr" aria-hidden="true">→</span></span>
        </div>
      </TLink>
      {canAdd && req && (
        existing ? (
          <button
            type="button"
            className="pcard__add is-added"
            onClick={() => req.openQtyPicker ? req.openQtyPicker(p) : req.setQtyPickerProduct(p)}
            aria-label={`Change quantity for ${p.name}`}
          >
            ✓ Qty: {existing.quantity} ▾
          </button>
        ) : (
          <button
            type="button"
            className="pcard__add"
            onClick={() => req.setQtyPickerProduct(p)}
            aria-label={`Add ${p.name} to Pharmacy Requirement List`}
          >
            + Add to Requirement
          </button>
        )
      )}
    </article>
  );
}
