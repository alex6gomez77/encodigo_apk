import { useCallback, useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { FontAwesome5 } from '@expo/vector-icons';
import { Alert } from '../utils/notifications';
import Modal from './NotificationModal';
import { AppText as Text, AppTextInput as TextInput } from './AppText';
import ScreenHeader from './ScreenHeader';

export default function EtapasScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [etapas, setEtapas] = useState([]);
  const [busqueda, setBusqueda] = useState('');
  const [modalVisible, setModalVisible] = useState(false);
  const [editarId, setEditarId] = useState(null);
  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState('');

  const cargarEtapas = useCallback(async () => {
    try {
      const lista = await db.getAllAsync(
        `SELECT etapas.IDEtapa, etapas.Etapa,
                COUNT(subetapas.IDSubEtapa) AS subetapas_asociadas
         FROM etapas
         LEFT JOIN subetapas ON subetapas.IDEtapa = etapas.IDEtapa
         GROUP BY etapas.IDEtapa, etapas.Etapa
         ORDER BY etapas.IDEtapa`
      );
      setEtapas(lista);
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      Alert.alert('Error', `No se pudieron cargar las etapas. ${detalle}`);
    }
  }, [db]);

  useFocusEffect(
    useCallback(() => {
      cargarEtapas();
    }, [cargarEtapas])
  );

  const etapasFiltradas = etapas.filter((etapa) => {
    const termino = busqueda.trim().toLocaleLowerCase();
    return (
      String(etapa.IDEtapa).includes(termino) ||
      String(etapa.Etapa ?? '').toLocaleLowerCase().includes(termino)
    );
  });

  const limpiarFormulario = () => {
    setEditarId(null);
    setCodigo('');
    setNombre('');
  };

  const cerrarFormulario = () => {
    setModalVisible(false);
    limpiarFormulario();
  };

  const abrirNueva = () => {
    limpiarFormulario();
    setModalVisible(true);
  };

  const abrirEdicion = (etapa) => {
    setEditarId(etapa.IDEtapa);
    setCodigo(String(etapa.IDEtapa));
    setNombre(etapa.Etapa ?? '');
    setModalVisible(true);
  };

  const guardarEtapa = async () => {
    const codigoLimpio = codigo.trim();
    const nombreLimpio = nombre.trim();
    const codigoNumerico = Number(codigoLimpio);

    if (!/^\d+$/.test(codigoLimpio) || !Number.isSafeInteger(codigoNumerico) || codigoNumerico <= 0) {
      Alert.alert('Validación', 'El código debe ser un número entero positivo.');
      return;
    }
    if (!nombreLimpio) {
      Alert.alert('Validación', 'Escribe el nombre de la etapa.');
      return;
    }
    if (nombreLimpio.length > 50) {
      Alert.alert('Validación', 'El nombre no puede superar los 50 caracteres.');
      return;
    }

    try {
      await db.withTransactionAsync(async () => {
        const etapaConCodigo = await db.getFirstAsync(
          `SELECT IDEtapa FROM etapas
           WHERE IDEtapa = ? AND IDEtapa != ?
           LIMIT 1`,
          codigoNumerico,
          editarId ?? -1
        );
        if (etapaConCodigo) {
          throw new Error('Ya existe una etapa con ese código.');
        }

        const etapaConNombre = await db.getFirstAsync(
          `SELECT IDEtapa FROM etapas
           WHERE TRIM(Etapa) = ? COLLATE NOCASE
             AND IDEtapa != ?
           LIMIT 1`,
          nombreLimpio,
          editarId ?? -1
        );
        if (etapaConNombre) {
          throw new Error('Ya existe una etapa con ese nombre.');
        }

        if (editarId == null) {
          const resultado = await db.runAsync(
            'INSERT INTO etapas (IDEtapa, Etapa) VALUES (?, ?)',
            codigoNumerico,
            nombreLimpio
          );
          if (resultado.changes !== 1) {
            throw new Error('La base de datos no confirmó la creación de la etapa.');
          }
        } else {
          const resultado = await db.runAsync(
            'UPDATE etapas SET IDEtapa = ?, Etapa = ? WHERE IDEtapa = ?',
            codigoNumerico,
            nombreLimpio,
            editarId
          );
          if (resultado.changes !== 1) {
            throw new Error('No se encontró la etapa que se intenta actualizar.');
          }
          if (String(codigoNumerico) !== String(editarId)) {
            await db.runAsync(
              'UPDATE subetapas SET IDEtapa = ? WHERE IDEtapa = ?',
              codigoNumerico,
              editarId
            );
          }
        }
      });

      cerrarFormulario();
      await cargarEtapas();
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      const esValidacion = detalle.startsWith('Ya existe una etapa');
      Alert.alert(
        esValidacion ? 'Validación' : 'Error',
        esValidacion ? detalle : `No se pudo guardar la etapa. ${detalle}`
      );
    }
  };

  const eliminarEtapa = (etapa) => {
    const cantidadSubetapas = Number(etapa.subetapas_asociadas ?? 0);
    const detalleSubetapas = cantidadSubetapas
      ? ` También se eliminarán sus ${cantidadSubetapas} subetapa(s) vinculada(s).`
      : '';

    Alert.alert(
      'Confirmar eliminación',
      `¿Quieres eliminar la etapa "${etapa.Etapa}"?${detalleSubetapas}`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            try {
              await db.withTransactionAsync(async () => {
                const usos = await db.getFirstAsync(
                  `SELECT COUNT(*) AS total
                   FROM subetapas
                   INNER JOIN listadodecantidades
                     ON listadodecantidades.IDSubEtapa = subetapas.IDSubEtapa
                   WHERE subetapas.IDEtapa = ?`,
                  etapa.IDEtapa
                );
                if (Number(usos?.total ?? 0) > 0) {
                  throw new Error(
                    'Esta etapa tiene subetapas asignadas a renglones de obra. No se eliminó ningún dato.'
                  );
                }

                await db.runAsync('DELETE FROM subetapas WHERE IDEtapa = ?', etapa.IDEtapa);
                const resultado = await db.runAsync(
                  'DELETE FROM etapas WHERE IDEtapa = ?',
                  etapa.IDEtapa
                );
                if (resultado.changes !== 1) {
                  throw new Error('No se encontró la etapa que se intenta eliminar.');
                }
              });
              await cargarEtapas();
            } catch (error) {
              const detalle = error instanceof Error ? error.message : String(error);
              const estaEnUso = detalle.startsWith('Esta etapa tiene subetapas');
              Alert.alert(
                estaEnUso ? 'No se puede eliminar' : 'Error',
                estaEnUso ? detalle : `No se pudo eliminar la etapa. ${detalle}`
              );
            }
          },
        },
      ]
    );
  };

  const renderEtapa = ({ item }) => (
    <View style={styles.item}>
      <View style={styles.itemInfo}>
        <Text style={styles.itemName}>{item.Etapa}</Text>
        <Text style={styles.itemDetails}>
          Código: {item.IDEtapa} · Subetapas: {Number(item.subetapas_asociadas ?? 0)}
        </Text>
      </View>
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Editar etapa ${item.Etapa}`}
          onPress={() => abrirEdicion(item)}
          style={styles.actionButton}
        >
          <FontAwesome5 name="edit" size={17} color="#4b86b4" />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Eliminar etapa ${item.Etapa}`}
          onPress={() => eliminarEtapa(item)}
          style={styles.actionButton}
        >
          <FontAwesome5 name="trash" size={17} color="#c62828" />
        </Pressable>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <ScreenHeader title="ETAPAS" count={etapas.length} onBack={() => router.back()} />

      <View style={styles.searchContainer}>
        <FontAwesome5 name="search" size={16} color="#667085" />
        <TextInput
          accessibilityLabel="Buscar etapas"
          placeholder="Buscar por código o nombre..."
          value={busqueda}
          onChangeText={setBusqueda}
          style={styles.searchInput}
        />
        {!!busqueda && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Limpiar búsqueda"
            onPress={() => setBusqueda('')}
            hitSlop={8}
          >
            <FontAwesome5 name="times-circle" size={17} color="#667085" />
          </Pressable>
        )}
      </View>

      <FlatList
        data={etapasFiltradas}
        keyExtractor={(item) => String(item.IDEtapa)}
        renderItem={renderEtapa}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        ListEmptyComponent={
          <Text style={styles.emptyText}>
            {busqueda ? 'No hay etapas que coincidan con la búsqueda.' : 'Aún no hay etapas.'}
          </Text>
        }
      />

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Agregar etapa"
        onPress={abrirNueva}
        style={styles.addButton}
      >
        <FontAwesome5 name="plus" size={20} color="#ffffff" />
      </Pressable>

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent
        onRequestClose={cerrarFormulario}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <Text style={styles.modalTitle}>
              {editarId == null ? 'Agregar etapa' : 'Editar etapa'}
            </Text>
            <Text style={styles.label}>Código</Text>
            <TextInput
              accessibilityLabel="Código de la etapa"
              style={styles.input}
              value={codigo}
              onChangeText={setCodigo}
              keyboardType="number-pad"
              maxLength={10}
            />
            <Text style={styles.label}>Nombre</Text>
            <TextInput
              accessibilityLabel="Nombre de la etapa"
              style={styles.input}
              value={nombre}
              onChangeText={setNombre}
              maxLength={50}
              returnKeyType="done"
              onSubmitEditing={guardarEtapa}
            />
            <View style={styles.modalActions}>
              <Pressable style={styles.saveButton} onPress={guardarEtapa}>
                <Text style={styles.buttonText}>
                  {editarId == null ? 'AGREGAR' : 'GUARDAR'}
                </Text>
              </Pressable>
              <Pressable style={styles.cancelButton} onPress={cerrarFormulario}>
                <Text style={styles.buttonText}>CANCELAR</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#ffffff',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 12,
    marginVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#cccccc',
    borderRadius: 8,
    backgroundColor: '#ffffff',
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
  },
  listContent: {
    paddingHorizontal: 8,
    paddingBottom: 96,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    marginVertical: 5,
    marginHorizontal: 4,
    padding: 14,
    borderWidth: 1,
    borderColor: '#e5eaf2',
    borderRadius: 10,
    backgroundColor: '#ffffff',
  },
  itemInfo: {
    flex: 1,
    paddingRight: 8,
  },
  itemName: {
    color: '#192f6a',
    fontSize: 16,
    fontWeight: '700',
  },
  itemDetails: {
    color: '#667085',
    fontSize: 13,
    marginTop: 4,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  actionButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    padding: 20,
    color: '#667085',
    textAlign: 'center',
  },
  addButton: {
    position: 'absolute',
    right: 24,
    bottom: 28,
    width: 56,
    height: 56,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 28,
    backgroundColor: '#192f6a',
    elevation: 4,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 20,
  },
  modalContainer: {
    backgroundColor: '#ffffff',
    borderRadius: 10,
    padding: 18,
  },
  modalTitle: {
    color: '#192f6a',
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: 8,
  },
  label: {
    color: '#344054',
    fontWeight: '600',
    marginTop: 8,
  },
  input: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: '#cccccc',
    borderRadius: 6,
    paddingHorizontal: 10,
    marginTop: 5,
    backgroundColor: '#ffffff',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 18,
  },
  saveButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: 6,
    backgroundColor: '#4b86b4',
  },
  cancelButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    borderRadius: 6,
    backgroundColor: '#667085',
  },
  buttonText: {
    color: '#ffffff',
    fontWeight: '700',
  },
});
