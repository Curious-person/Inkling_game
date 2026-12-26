import React from 'react';

/* The octopus is the logo. The same file is the browser tab icon, so there is one drawing to change.
   Pass name={false} where the name is already on the page. */
export default function Brand({ size = 26, name = true }) {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
      <img src={import.meta.env.BASE_URL + 'favicon.svg'} alt="" width={size} height={size} draggable="false" style={{ display: 'block' }} />
      {name ? 'Inkling' : null}
    </span>
  );
}
