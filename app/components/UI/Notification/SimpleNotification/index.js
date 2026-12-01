import PropTypes from 'prop-types';
import useNotificationToast from '../useNotificationToast';

function SimpleNotification({ onDismissComplete, currentNotification }) {
  useNotificationToast({
    id: currentNotification.id,
    status: currentNotification.status,
    data: {
      title: currentNotification.title,
      description: currentNotification.description,
    },
    onDismissComplete,
  });

  return null;
}

SimpleNotification.propTypes = {
  currentNotification: PropTypes.object,
  onDismissComplete: PropTypes.func,
};

export default SimpleNotification;
