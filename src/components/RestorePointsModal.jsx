import React from 'react';
import { History } from 'lucide-react';
import { Modal } from './Modal';
import { RestorePointsList } from './RestorePointsList';

export function RestorePointsModal({ isOpen, onClose, backup, onRestore }) {
  if (!isOpen) return null;
  return (
    <Modal
      title="Puntos de restauración"
      icon={History}
      subtitle="Viven en este navegador: no sustituyen a un respaldo descargado."
      onClose={onClose}
    >
      <RestorePointsList backup={backup} onRestore={onRestore} />
    </Modal>
  );
}
