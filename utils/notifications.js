import { Pressable, StyleSheet, Text, View } from 'react-native';
import { alert as yoooAlert } from 'yooo-native';
import { toast } from 'react-native-toastify-expo';

const modalesActivos = new Set();

export const registrarModalDeNotificaciones = () => {
  const modal = {};
  modalesActivos.add(modal);
  return () => modalesActivos.delete(modal);
};

const DialogoConOpciones = ({ titulo, mensaje, botones, alSeleccionar }) => (
  <View style={styles.dialog}>
    <Text style={styles.title}>{titulo}</Text>
    {!!mensaje && <Text style={styles.message}>{mensaje}</Text>}
    <View style={styles.actions}>
      {botones.map((boton, index) => (
        <Pressable
          key={`${boton.text}-${index}`}
          accessibilityRole="button"
          onPress={() => alSeleccionar(boton)}
          style={[
            styles.button,
            boton.style === 'cancel'
              ? styles.cancelButton
              : boton.style === 'destructive'
                ? styles.destructiveButton
                : styles.primaryButton,
          ]}
        >
          <Text
            style={[
              styles.buttonText,
              boton.style === 'cancel' && styles.cancelButtonText,
            ]}
          >
            {boton.text}
          </Text>
        </Pressable>
      ))}
    </View>
  </View>
);

const mostrarDialogoConOpciones = (titulo, mensaje, botones, opciones) => {
  let alertaId;
  alertaId = yoooAlert.custom(
    <DialogoConOpciones
      titulo={titulo}
      mensaje={mensaje}
      botones={botones}
      alSeleccionar={(boton) => {
        yoooAlert.dismiss(alertaId);
        boton.onPress?.();
      }}
    />,
    opciones
  );
  return alertaId;
};

const alert = {
  alert(titulo, mensaje, botones, opciones) {
    const tituloNormalizado = String(titulo || '').trim().toLowerCase();
    const mensajeNormalizado = String(mensaje || '');

    if (!botones?.length) {
      if (tituloNormalizado === 'validación') {
        return toast.warning(mensajeNormalizado, {
          title: titulo,
          duration: 4500,
          position: 'top',
        });
      }

      if (
        tituloNormalizado === 'éxito' ||
        tituloNormalizado === 'obra eliminada' ||
        tituloNormalizado === 'renglón actualizado' ||
        tituloNormalizado === 'renglón añadido'
      ) {
        return toast.success(mensajeNormalizado, {
          title: titulo,
          duration: 3500,
          position: 'top',
        });
      }

      if (tituloNormalizado === 'copiado') {
        return toast.info(mensajeNormalizado, {
          title: titulo,
          duration: 3000,
          position: 'top',
        });
      }
    }

    const dialogButtons = botones?.length
      ? [...botones]
      : [{ text: 'OK', style: 'cancel' }];

    if (modalesActivos.size > 0) {
      return toast.show({
        title: titulo,
        message: mensajeNormalizado,
        type:
          tituloNormalizado.includes('error') ||
          dialogButtons.some((button) => button.style === 'destructive')
          ? 'error'
          : 'info',
        duration: Infinity,
        position: 'top',
        dismissible: false,
        onHide: opciones?.onDismiss,
        render: ({ hide }) => (
          <DialogoConOpciones
            titulo={titulo}
            mensaje={mensajeNormalizado}
            botones={dialogButtons}
            alSeleccionar={(boton) => {
              hide();
              boton.onPress?.();
            }}
          />
        ),
      });
    }

    if (tituloNormalizado.includes('error') && !botones?.length) {
      let alertaId;
      alertaId = yoooAlert.error(titulo, {
        description: mensajeNormalizado,
        action: {
          label: 'OK',
          onClick: () => yoooAlert.dismiss(alertaId),
        },
        onDismiss: opciones?.onDismiss,
      });
      return alertaId;
    }

    if (
      dialogButtons.length > 2 ||
      (dialogButtons.length === 1 && dialogButtons[0].style === 'destructive')
    ) {
      return mostrarDialogoConOpciones(titulo, mensaje, dialogButtons, opciones);
    }

    if (dialogButtons.length === 1) {
      dialogButtons[0] = { ...dialogButtons[0], style: 'cancel' };
    }

    return yoooAlert.dialog(titulo, mensaje, dialogButtons, opciones);
  },
};

export const Alert = alert;

const styles = StyleSheet.create({
  dialog: {
    width: '100%',
    maxWidth: 420,
    padding: 20,
    borderRadius: 16,
    backgroundColor: '#fff',
    elevation: 10,
  },
  title: {
    color: '#192f6a',
    fontSize: 18,
    fontWeight: '700',
  },
  message: {
    marginTop: 10,
    color: '#333',
    fontSize: 15,
    lineHeight: 21,
  },
  actions: {
    marginTop: 20,
    gap: 8,
  },
  button: {
    minHeight: 44,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 9,
  },
  primaryButton: {
    backgroundColor: '#4b86b4',
  },
  destructiveButton: {
    backgroundColor: '#c93737',
  },
  cancelButton: {
    backgroundColor: '#eef1f5',
  },
  buttonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  cancelButtonText: {
    color: '#333',
  },
});
