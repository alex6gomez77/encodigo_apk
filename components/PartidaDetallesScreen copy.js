import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Alert } from '../utils/notifications';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { actualizarImportesPartidasDesdeListado, insertarDetallesPartidaPlantilla } from '../db/database';
import { AppText as Text, AppTextInput as TextInput } from './AppText';
import Modal from './NotificationModal';
import ScreenHeader from './ScreenHeader';

const formatearValor = (valor) => {
  const texto = String(valor ?? '').trim();
  if (!texto || texto.toUpperCase() === 'NULL') return null;

  const numero = Number(texto);
  return Number.isFinite(numero) ? numero.toFixed(2) : texto;
};

export default function PartidaDetallesScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const { obraId: obraIdParam } = useLocalSearchParams();
  const obraId = Array.isArray(obraIdParam) ? obraIdParam[0] : obraIdParam;
  const [obra, setObra] = useState(null);
  const [detalles, setDetalles] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [errorCarga, setErrorCarga] = useState('');
  const [detalleEditando, setDetalleEditando] = useState(null);
  const [formDetalle, setFormDetalle] = useState(null);
  const [guardando, setGuardando] = useState(false);
  const [elementosDesplegados, setElementosDesplegados] = useState(true);

  useEffect(() => {
    let cancelado = false;
    setCargando(true);
    setErrorCarga('');
    setObra(null);
    setDetalles([]);
    setDetalleEditando(null);
    setFormDetalle(null);

    const cargar = async () => {
      const id = Number(obraId);
      if (!Number.isSafeInteger(id) || id <= 0) {
        setErrorCarga('No se indicó una obra válida.');
        setCargando(false);
        return;
      }

      try {
        const obraCargada = await db.getFirstAsync(
          'SELECT id, codigo, obra, precio FROM obras WHERE id = ?',
          id
        );
        if (cancelado) return;
        if (!obraCargada) {
          throw new Error(`No se encontró la obra ${id}.`);
        }

        await db.withTransactionAsync(async () => {
          if (cancelado) return;
          const existentes = await db.getFirstAsync(
            'SELECT COUNT(*) AS total FROM partidaDetalles WHERE IDObra = ?',
            id
          );
          if (!existentes?.total) {
            await insertarDetallesPartidaPlantilla(db, id);
          }
        });
        if (cancelado) return;

        const detallesCargados = await db.getAllAsync(
          `SELECT pd.rowid AS detalleId, pd.IDObra, pd.IDPresupuesto, pd.IDPartida,
                  pd.IDSubPartida, pd.Fila, plantilla.Concepto, pd.Tipo,
                  pd.Importe, pd.CoefAjuste, pd.Activo, pd.ImporteMO
           FROM partidaDetalles pd
           LEFT JOIN plantillaSubPartidas plantilla
             ON plantilla.IDSubPartida = pd.IDSubPartida
           WHERE pd.IDObra = ?
           ORDER BY pd.IDPresupuesto ASC, pd.IDPartida ASC, pd.IDSubPartida ASC`,
          id
        );
        if (cancelado) return;

        setObra(obraCargada);
        setDetalles(detallesCargados);
      } catch (error) {
        if (cancelado) return;
        const mensaje = error instanceof Error ? error.message : String(error);
        setErrorCarga(mensaje);
        Alert.alert('Error', `No se pudieron cargar las partidas de la obra. ${mensaje}`);
      } finally {
        if (!cancelado) setCargando(false);
      }
    };

    cargar();
    return () => {
      cancelado = true;
    };
  }, [db, obraId]);

  const iniciarEdicion = (item) => {
    if (Number(item.Activo) !== 1) return;

    const valorEditable = (valor) => {
      const texto = String(valor ?? '').trim();
      return texto.toUpperCase() === 'NULL' ? '' : texto;
    };

    setDetalleEditando(item);
    setFormDetalle({
      importe: valorEditable(item.Importe),
      importeMO: valorEditable(item.ImporteMO),
      coefAjuste: valorEditable(item.CoefAjuste),
      activo: Number(item.Activo) === 1,
    });
  };

  const cancelarEdicion = () => {
    if (guardando) return;
    setDetalleEditando(null);
    setFormDetalle(null);
  };

  const normalizarValorComparacion = (valor) => {
    const texto = String(valor ?? '').trim();
    if (!texto || texto.toUpperCase() === 'NULL') return 'NULL';
    const numero = Number(texto);
    return Number.isFinite(numero) ? String(numero) : texto;
  };

  const recalcularTotalesPadre = async (filas, campo) => {
    
    const filaModificada = String(detalleEditando.Fila ?? '').trim();
    const segmentos = filaModificada.split('.');

    for (let nivel = segmentos.length - 1; nivel > 0; nivel -= 1) {
      const filaPadre = segmentos.slice(0, nivel).join('.');
      const padre = filas.find(
        (fila) => String(fila.Fila ?? '').trim() === filaPadre
      );
      if (!padre) continue;

      const prefijoHijo = `${filaPadre}.`;
      const hijos = filas.filter((fila) => {
        const filaHija = String(fila.Fila ?? '').trim();
        const resto = filaHija.startsWith(prefijoHijo)
          ? filaHija.slice(prefijoHijo.length)
          : '';
        return Boolean(resto) && !resto.includes('.');
      });
      if (!hijos.length) continue;

      let total = 0;
      let tieneImportes = false;
      for (const hijo of hijos) {
        const valor = String(hijo[campo] ?? '').trim();
        if (!valor || valor.toUpperCase() === 'NULL') continue;

        const importe = Number(valor);
        if (!Number.isFinite(importe)) {
          throw new Error(`El valor de ${campo} en la fila ${hijo.Fila} no es numérico.`);
        }
        total += importe;
        tieneImportes = true;
      }

      const totalGuardado = tieneImportes ? total.toFixed(2) : 'NULL';
      await db.runAsync(
        `UPDATE partidaDetalles
         SET ${campo} = ?
         WHERE rowid = ? AND IDObra = ? AND IDPresupuesto = ?`,
        totalGuardado,
        padre.detalleId,
        padre.IDObra,
        padre.IDPresupuesto
      );
      padre[campo] = totalGuardado;
    }
  };

  const guardarEdicion = async () => {
    if (!detalleEditando || !formDetalle) return;

    const convertirValor = (campo, valor) => {
      const texto = valor.trim().replace(',', '.');
      if (!texto) return 'NULL';
      const numero = Number(texto);
      if (!Number.isFinite(numero)) {
        throw new Error(`El campo ${campo} debe contener un número válido.`);
      }
      return String(numero);
    };

    let importe;
    let importeMO;
    let coefAjuste;
    try {
      importe = convertirValor('Importe', formDetalle.importe);
      importeMO = convertirValor('Importe MO', formDetalle.importeMO);
      coefAjuste = convertirValor('Coef. ajuste', formDetalle.coefAjuste);
    } catch (error) {
      Alert.alert('Validación', error.message);
      return;
    }

    const importeCambio =
      normalizarValorComparacion(importe) !==
      normalizarValorComparacion(detalleEditando.Importe);
    const importeMOCambio =
      normalizarValorComparacion(importeMO) !==
      normalizarValorComparacion(detalleEditando.ImporteMO);

    setGuardando(true);
    try {
      let detallesActualizados;
      await db.withTransactionAsync(async () => {
        const resultado = await db.runAsync(
          `UPDATE partidaDetalles
           SET Importe = ?, ImporteMO = ?, CoefAjuste = ?, Activo = ?
           WHERE rowid = ? AND IDObra = ? AND Activo = 1`,
          importe,
          importeMO,
          coefAjuste,
          formDetalle.activo ? 1 : 0,
          detalleEditando.detalleId,
          detalleEditando.IDObra
        );
        if (resultado.changes !== 1) {
          throw new Error('El detalle no existe o ya no está activo para edición.');
        }

        const filas = await db.getAllAsync(
          `SELECT rowid AS detalleId, IDObra, IDPresupuesto, Fila, Importe, ImporteMO
           FROM partidaDetalles
           WHERE IDObra = ? AND IDPresupuesto = ?`,
          detalleEditando.IDObra,
          detalleEditando.IDPresupuesto
        );
        if (importeCambio) await recalcularTotalesPadre(filas, 'Importe');
        if (importeMOCambio) await recalcularTotalesPadre(filas, 'ImporteMO');

        detallesActualizados = await db.getAllAsync(
          `SELECT pd.rowid AS detalleId, pd.IDObra, pd.IDPresupuesto, pd.IDPartida,
                  pd.IDSubPartida, pd.Fila, plantilla.Concepto, pd.Tipo,
                  pd.Importe, pd.CoefAjuste, pd.Activo, pd.ImporteMO
           FROM partidaDetalles pd
           LEFT JOIN plantillaSubPartidas plantilla
             ON plantilla.IDSubPartida = pd.IDSubPartida
           WHERE pd.IDObra = ?
           ORDER BY pd.IDPresupuesto ASC, pd.IDPartida ASC, pd.IDSubPartida ASC`,
          detalleEditando.IDObra
        );
      });
      setDetalles(detallesActualizados);      

      if(detallesActualizados.length > 0) actualizarImportesPartidasDesdeListado(db, detalleEditando.IDObra);

      setDetalleEditando(null);
      setFormDetalle(null);
    } catch (error) {
      const mensaje = error instanceof Error ? error.message : String(error);
      Alert.alert('Error', `No se pudieron guardar los cambios. ${mensaje}`);
    } finally {
      setGuardando(false);
    }
  };

  const renderDetalle = ({ item }) => {
    const esPartidaPrincipal = Number(item.Tipo) === 0;
    const importe = formatearValor(item.Importe);
    const importeMO = formatearValor(item.ImporteMO);
    const coeficiente = formatearValor(item.CoefAjuste);

    const desplegar = !esPartidaPrincipal && elementosDesplegados ? 1 : esPartidaPrincipal ? 1 : 0;

    return (

      desplegar &&  (
        <></>
      <View style={[styles.detalle, esPartidaPrincipal && styles.partidaPrincipal]}>
        <View style={styles.encabezadoDetalle}>
          <Text style={styles.fila}>{item.Fila}</Text>         
          <Text style={[styles.concepto, esPartidaPrincipal && styles.conceptoPrincipal]}>
            {String(item.Concepto ?? '').trim()} 
          </Text>          
        </View>
        <View style={styles.valores}>
          {importe !== null && (
            <Text style={styles.valor}>Importe: ${importe}</Text>
          )}
          {importeMO !== null && (
            <Text style={styles.valor}>Importe MO: ${importeMO}</Text>
          )}
          {coeficiente !== null && (
            <Text style={styles.valor}>Coef. ajuste: {coeficiente}</Text>
          )}
        </View>
        {Number(item.Activo) === 1 && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Editar valores de la fila ${item.Fila}`}
            onPress={() => iniciarEdicion(item)}
            style={styles.botonEditar}
          >
            <Text style={styles.textoBotonEditar}>Editar valores</Text>
          </Pressable>
        )}
      </View>
    )
    );
  };

  return (
    <View style={styles.container}>
      <ScreenHeader
        title="DETALLES DE PARTIDAS"
        count={detalles.length}
        onBack={() => router.back()}
      />
      {obra && (
        <>
        <View style={styles.obra}>
          <View>
          <Text style={styles.nombreObra}>{obra.obra}</Text>
          {!!obra.codigo && <Text style={styles.codigoObra}>{obra.codigo}</Text>}
          <Text style={styles.precioObra}>Precio: ${obra.precio ? obra.precio.toFixed(4) : '0.00'} </Text>
          </View>
          <Pressable
              accessibilityRole="button"
              accessibilityLabel="Desplegar o desacoplar SubPartidas"
              onPress={() => setElementosDesplegados(!elementosDesplegados)}
              style={styles.supplyRemoveButton}
            >
            { !elementosDesplegados ?
              <FontAwesome5 name="chevron-up" size={14}  />
              :
              <FontAwesome5 name="chevron-down" size={14}  />
            }
          </Pressable>
        </View>
        
        </>
      )}
      {cargando ? (
        <ActivityIndicator color="#4b86b4" style={styles.loading} />
      ) : errorCarga ? (
        <Text style={styles.mensaje}>{errorCarga}</Text>
      ) : (
        <FlatList
          data={detalles}
          keyExtractor={(item) => String(item.detalleId)}
          renderItem={renderDetalle}
          contentContainerStyle={styles.lista}
          ListEmptyComponent={
            <Text style={styles.mensaje}>Esta obra no tiene detalles de partidas.</Text>
          }
        />
      )}
      <Modal
        visible={Boolean(detalleEditando && formDetalle)}
        animationType="slide"
        transparent
        onRequestClose={cancelarEdicion}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <Text style={styles.modalTitle}>Editar valores de partida</Text>
            <Text style={styles.modalConcepto}>
              {detalleEditando?.Fila} - {String(detalleEditando?.Concepto ?? '').trim()}
            </Text>
            <Text style={styles.notaCampos}>Deja un campo vacío para guardar NULL.</Text>
            {formDetalle && (
              <>
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  style={styles.scrollFormulario}
                  contentContainerStyle={styles.formulario}
                >
                  <Text style={styles.label}>Importe</Text>
                  <TextInput
                    style={styles.input}
                    value={formDetalle.importe}
                    onChangeText={(importe) =>
                      setFormDetalle((actual) => ({ ...actual, importe }))
                    }
                    keyboardType="decimal-pad"
                    selectTextOnFocus
                  />
                  <Text style={styles.label}>Importe MO</Text>
                  <TextInput
                    style={styles.input}
                    value={formDetalle.importeMO}
                    onChangeText={(importeMO) =>
                      setFormDetalle((actual) => ({ ...actual, importeMO }))
                    }
                    keyboardType="decimal-pad"
                    selectTextOnFocus
                  />
                  <Text style={styles.label}>Coeficiente de ajuste</Text>
                  <TextInput
                    style={styles.input}
                    value={formDetalle.coefAjuste}
                    onChangeText={(coefAjuste) =>
                      setFormDetalle((actual) => ({ ...actual, coefAjuste }))
                    }
                    keyboardType="decimal-pad"
                    selectTextOnFocus
                  />
                  <View style={styles.estadoEditable}>
                    <Text style={styles.label}>Activo</Text>
                    <Switch
                      value={formDetalle.activo}
                      onValueChange={(activo) =>
                        setFormDetalle((actual) => ({ ...actual, activo }))
                      }
                      trackColor={{ false: '#c7ccd1', true: '#8bb6d7' }}
                      thumbColor={formDetalle.activo ? '#4b86b4' : '#f4f3f4'}
                    />
                  </View>
                </ScrollView>
                <View style={styles.botonesModal}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={guardando}
                    onPress={guardarEdicion}
                    style={({ pressed }) => [
                      styles.botonModal,
                      styles.botonGuardar,
                      { opacity: guardando ? 0.5 : pressed ? 0.75 : 1 },
                    ]}
                  >
                    <Text style={styles.textoBotonModal}>
                      {guardando ? 'Guardando...' : 'Guardar'}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={guardando}
                    onPress={cancelarEdicion}
                    style={({ pressed }) => [
                      styles.botonModal,
                      styles.botonCancelar,
                      { opacity: guardando ? 0.5 : pressed ? 0.75 : 1 },
                    ]}
                  >
                    <Text style={styles.textoBotonModal}>Cancelar</Text>
                  </Pressable>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  obra: {
    marginHorizontal: 12,
    marginTop: 10,
    marginBottom: 4,
    flexDirection: 'row',
    paddingRight: 20
  },
  nombreObra: {
    color: '#192f6a',
    fontSize: 16,
    fontWeight: 'bold',
  },
  precioObra: {
    color: '#192f6a',
    fontSize: 14,
  },
  codigoObra: {
    color: '#667085',
    marginTop: 2,
  },
  lista: {
    paddingHorizontal: 10,
    paddingBottom: 16,
  },
  detalle: {
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  partidaPrincipal: {
    backgroundColor: '#f1f5f9',
  },
  encabezadoDetalle: {
    flexDirection: 'row',
    gap: 8,
    alignItems: 'flex-start',
  },
  fila: {
    minWidth: 32,
    color: '#192f6a',
    fontWeight: 'bold',
  },
  concepto: {
    flex: 1,
    color: '#222',
  },
  conceptoPrincipal: {
    color: '#192f6a',
    fontWeight: 'bold',
  },
  valores: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginTop: 6,
    marginLeft: 40,
  },
  valor: {
    color: '#555',
    fontSize: 12,
  },
  botonEditar: {
    alignSelf: 'flex-end',
    marginTop: 8,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  textoBotonEditar: {
    color: '#4b86b4',
    fontSize: 13,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  modalContainer: {
    width: '100%',
    height: '85%',
    maxHeight: '85%',
    padding: 16,
    borderRadius: 10,
    backgroundColor: '#fff',
  },
  modalTitle: {
    color: '#192f6a',
    fontSize: 18,
    fontWeight: 'bold',
  },
  modalConcepto: {
    color: '#444',
    marginTop: 6,
  },
  notaCampos: {
    color: '#667085',
    fontSize: 12,
    marginTop: 4,
  },
  formulario: {
    paddingTop: 10,
    paddingBottom: 8,
  },
  scrollFormulario: {
    flex: 1,
    minHeight: 0,
  },
  label: {
    color: '#333',
    fontWeight: '600',
    marginTop: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 4,
  },
  estadoEditable: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  botonesModal: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 12,
    flexShrink: 0,
  },
  botonModal: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 48,
    borderRadius: 5,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  textoBotonModal: {
    color: '#1d5f91',
    fontWeight: '600',
  },
  botonGuardar: {
    backgroundColor: '#1d5f91',
    borderColor: '#174b73',
    borderWidth: 1,
  },
  botonCancelar: {
    backgroundColor: '#596579',
    borderColor: '#424d5e',
    borderWidth: 1,
  },
  loading: {
    marginTop: 24,
  },
  mensaje: {
    color: '#667085',
    padding: 16,
    textAlign: 'center',
  },
  supplyRemoveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
   // gap: 6,
   // marginBottom: 6,
    //paddingVertical: 4,
  },
});
