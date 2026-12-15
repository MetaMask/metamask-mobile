import React, { useCallback, useEffect, useState } from 'react';
import LoaderModal from './LoaderModal';
import Loader from './Loader';

const SwitchLoadingModal = ({
  loading,
  loadingText,
  error,
  onDismiss,
}: {
  loading: boolean;
  loadingText: string;
  error?: string;
  onDismiss?: () => void;
}) => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    setIsVisible(loading || !!error);
  }, [loading, error]);

  const handleVisibility = useCallback(() => {
    setIsVisible(false);
    if (error) {
      onDismiss?.();
    }
  }, [error, onDismiss]);

  return (
    <LoaderModal isVisible={isVisible} onCancel={handleVisibility}>
      <Loader
        loadingText={loadingText}
        errorText={error}
        onDismiss={handleVisibility}
      />
    </LoaderModal>
  );
};

export default SwitchLoadingModal;
