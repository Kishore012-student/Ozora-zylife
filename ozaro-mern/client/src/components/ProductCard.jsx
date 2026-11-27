import React from 'react';
import { TLink } from '../site.jsx';
import { img } from '../api.js';
import { CATEGORIES, CATEGORY_TONE } from '../constants.js';
import { useRequirement } from './RequirementContext.jsx';

export default function ProductCard({ p, className = '' }) {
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
