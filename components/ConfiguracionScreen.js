import { View, StyleSheet, ScrollView, Pressable } from 'react-native';
import { Link, useRouter } from 'expo-router';
import { AppText as Text } from './AppText';
import ScreenHeader from './ScreenHeader';
import { FontAwesome5 } from '@expo/vector-icons';

export default function ConfiguracionScreen() {
  const router = useRouter();
  const opciones = [
    { icon: 'users', label: 'Clientes', color: '#192f6a', ruta: '/Clientes' },
    { icon: 'boxes', label: 'Suministros', color: '#192f6a', ruta: '/Suministros' },
    { icon: 'id-badge', label: 'Cargos', color: '#192f6a', ruta: '/Cargos' },
    { icon: 'clipboard-list', label: 'Objetos de Obra', color: '#192f6a', origen: 'configuracion' },
    { icon: 'sliders-h', label: 'Generales', color: '#192f6a', ruta: '/Generales' },
    { icon: 'key', label: 'Licencia', color: '#192f6a', ruta: '/Licencia' },
    { icon: 'signature', label: 'Firmas', color: '#192f6a', ruta: '/Firmas' },
  ];

  const navegar = (opcion) => {
    if (opcion.ruta) {
      router.push(opcion.ruta);
    } else if (opcion.origen) {
      router.push({ pathname: '/Objetos', params: { origen: opcion.origen } });
    }
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title="CONFIGURACIÓN" onBack={() => router.back()} />

      <ScrollView contentContainerStyle={styles.scrollContent}>
        {opciones.map((opcion, index) => (
          <Pressable key={index} onPress={() => navegar(opcion)} style={styles.boton}>
            <FontAwesome5 name={opcion.icon} size={28} color={opcion.color} />
            <Text style={styles.botonTexto}>{opcion.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 80,
    alignItems: 'center',
    gap: 16,
  },
  boton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8f9fa',
    borderWidth: 1,
    borderColor: '#e0e0e0',
    borderRadius: 10,
    paddingVertical: 16,
    paddingHorizontal: 16,
    width: '100%',
    maxWidth: 400,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 3,
  },
  botonTexto: {
    marginLeft: 16,
    fontSize: 16,
    fontWeight: '600',
    color: '#192f6a',
  },
});
