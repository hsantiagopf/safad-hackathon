import React from 'react';

/** Si algo de Spotify falla al renderizar, desaparece en silencio sin afectar al resto de la pantalla. */
export class SpotifyErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error) {
    if (typeof console !== 'undefined') console.debug('[spotify] widget desactivado tras un error:', error);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
