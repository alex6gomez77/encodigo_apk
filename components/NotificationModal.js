import { useEffect } from 'react';
import { Modal as NativeModal } from 'react-native';
import { ToastHost } from 'react-native-toastify-expo';
import { registrarModalDeNotificaciones } from '../utils/notifications';

export default function NotificationModal({ children, visible = false, ...props }) {
  useEffect(() => {
    if (!visible) return undefined;
    return registrarModalDeNotificaciones();
  }, [visible]);

  return (
    <NativeModal {...props} visible={visible}>
      {children}
      {visible && <ToastHost />}
    </NativeModal>
  );
}
