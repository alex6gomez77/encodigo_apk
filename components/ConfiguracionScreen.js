import { View, StyleSheet, ScrollView, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText as Text } from './AppText';
import ScreenHeader from './ScreenHeader';
import { FontAwesome5 } from '@expo/vector-icons';

const secciones = [
  {
    titulo: 'CATÁLOGOS',
    opciones: [
      {
        icon: 'users',
        label: 'Clientes',
        descripcion: 'Gestiona tus clientes',
        ruta: '/Clientes',
      },
      {
        icon: 'boxes',
        label: 'Suministros',
        descripcion: 'Consulta los recursos',
        ruta: '/Suministros',
      },
      {
        icon: 'layer-group',
        label: 'Etapas',
        descripcion: 'Administra las etapas de obra',
        ruta: '/Etapas',
      },
      {
        icon: 'clipboard-list',
        label: 'Objetos de Obra',
        descripcion: 'Organiza los objetos',
        origen: 'configuracion',
      },
      {
        icon: 'signature',
        label: 'Firmas',
        descripcion: 'Administra los firmantes',
        ruta: '/Firmas',
      },
    ],
  },
  {
    titulo: 'APLICACIÓN',
    opciones: [
      {
        icon: 'sliders-h',
        label: 'Generales',
        descripcion: 'Datos y parámetros',
        ruta: '/Generales',
      },
      {
        icon: 'key',
        label: 'Licencia',
        descripcion: 'Estado de activación',
        ruta: '/Licencia',
      },
    ],
  },
];

export default function ConfiguracionScreen() {
  const router = useRouter();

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
        <View style={styles.intro}>
          
          <Text style={styles.introDescription}>
            Administración de catálogos y preferencias de la aplicación.
          </Text>
        </View>

        {secciones.map((seccion) => (
          <View key={seccion.titulo} style={styles.section}>
            <Text style={styles.sectionTitle}>{seccion.titulo}</Text>
            <View style={styles.grid}>
              {Array.from(
                { length: Math.ceil(seccion.opciones.length / 2) },
                (_, fila) => (
                  <View key={fila} style={styles.gridRow}>
                    {seccion.opciones
                      .slice(fila * 2, fila * 2 + 2)
                      .map((opcion) => (
                        <Pressable
                          key={opcion.label}
                          accessibilityRole="button"
                          accessibilityLabel={`Abrir ${opcion.label}`}
                          onPress={() => navegar(opcion)}
                          style={({ pressed }) => [
                            styles.card,
                            pressed && styles.cardPressed,
                          ]}
                        >
                          <View style={styles.cardHeader}>
                            <View style={styles.iconContainer}>
                              <FontAwesome5
                                name={opcion.icon}
                                size={20}
                                color="#192f6a"
                              />
                            </View>
                            <FontAwesome5
                              name="chevron-right"
                              size={13}
                              color="#8995a8"
                            />
                          </View>
                          <View>
                            <Text style={styles.cardTitle}>{opcion.label}</Text>
                            <Text style={styles.cardDescription}>
                              {opcion.descripcion}
                            </Text>
                          </View>
                        </Pressable>
                      ))}
                  </View>
                )
              )}
            </View>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f3f6fb',
  },
  scrollContent: {
    paddingHorizontal: 18,
    paddingTop: 22,
    paddingBottom: 36,
  },
  intro: {
    marginBottom: 26,
  },
  introTitle: {
    color: '#192f6a',
    fontSize: 22,
    fontWeight: '700',
  },
  introDescription: {
    color: '#667085',
    fontSize: 14,
    lineHeight: 20,
    marginTop: 5,
  },
  section: {
    margin: 22,
  },
  sectionTitle: {
    color: '#68758a',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 1,
    marginBottom: 10,
  },
  grid: {
    width: '100%',
  },
  gridRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  card: {
    width: '48%',
    minHeight: 142,
    justifyContent: 'space-between',
    padding: 16,
    marginBottom: 12,
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e5eaf2',
    borderRadius: 16,
    shadowColor: '#192f6a',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.06,
    shadowRadius: 8,
    elevation: 2,
  },
  cardPressed: {
    backgroundColor: '#f8faff',
    borderColor: '#bdcbea',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  iconContainer: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#edf2fc',
    borderRadius: 14,
  },
  cardTitle: {
    color: '#192f6a',
    fontSize: 15,
    fontWeight: '700',
  },
  cardDescription: {
    color: '#778399',
    fontSize: 12,
    lineHeight: 17,
    marginTop: 4,
  },
});
