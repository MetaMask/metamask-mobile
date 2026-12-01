import PropTypes from 'prop-types';
import useNotificationToast from '../useNotificationToast';

function SimpleNotification({
  onDismissComplete,
  dismissDuration,
  currentNotification,
}) {
  useNotificationToast({
    id: currentNotification.id,
    status: currentNotification.status,
    data: {
      title: currentNotification.title,
      description: currentNotification.description,
    },
    dismissDuration,
    onDismissComplete,
  });

  return null;
}

SimpleNotification.propTypes = {
  currentNotification: PropTypes.object,
  onDismissComplete: PropTypes.func,
  dismissDuration: PropTypes.number,
};

export default SimpleNotification;
