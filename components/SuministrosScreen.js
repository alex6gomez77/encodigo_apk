import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Alert } from '../utils/notifications';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { useFocusEffect } from '@react-navigation/native';
import { FontAwesome5 } from '@expo/vector-icons';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText as Text } from './AppText';
import ScreenHeader from './ScreenHeader';
import { commonStyles } from '../styles/commonStyles';
import { useSuministroSelection } from '../contexts/SuministroSelectionContext';
import { actualizarFiltro, contarSuministros, obtenerSuministros, obtenerComponentesSuministro } from '../db/database';

const PAGE_SIZE = 50;
const FILTRO_SUMINISTROS_ID = 'SUM';
const FILTRO_SUMINISTROS_SELECCION_ID = 'SUM_SEL';

const TIPOS = [
  { id: '1', label: 'Materiales' },
  { id: '2', label: 'Tarifas MO' },
  { id: '3', label: 'Costos Equipos' },
  { id: 'E', label: 'Normas Equipos' },
  { id: 'J', label: 'Juegos Productos' },
  { id: 'N', label: 'Normas MO' },
  { id: 'S', label: 'Semielaborados' },
];

export default function SuministrosScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const params = useLocalSearchParams();
  const modoSeleccion = params.soloMateriales === '1';
  const { setSelectedSuministro } = useSuministroSelection();
  const [suministros, setSuministros] = useState([]);
  const [precioSemielaborado, setPrecioSemielaborado] = useState(0);
  const [busqueda, setBusqueda] = useState('');
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [errorCarga, setErrorCarga] = useState('');
  const [selectedTipos, setSelectedTipos] = useState(
    modoSeleccion ? ['1', 'S', 'J'] : TIPOS.map((t) => t.id)
  );
  const [filtroCargado, setFiltroCargado] = useState(false);
  const [descripcionItem, setDescripcionItem] = useState(null);
  const [componentesSemielaborado, setComponentesSemielaborado] = useState([]);
  const busquedaRef = useRef(busqueda);
  const selectedTiposRef = useRef(selectedTipos);
  const filtroInicializadoRef = useRef(false);

  busquedaRef.current = busqueda;
  selectedTiposRef.current = selectedTipos;

  useFocusEffect(
    useCallback(() => {
      let activa = true;

      const cargarFiltro = async () => {
        filtroInicializadoRef.current = false;
        setFiltroCargado(false);
        const tablaId = modoSeleccion
          ? FILTRO_SUMINISTROS_SELECCION_ID
          : FILTRO_SUMINISTROS_ID;
        const tiposPredeterminados = modoSeleccion
          ? ['1', 'S', 'J']
          : TIPOS.map((tipo) => tipo.id);

        try {
          const filtro = await db.getFirstAsync(
            'SELECT valor FROM filtros WHERE tabla_id = ? ORDER BY id DESC LIMIT 1',
            [tablaId]
          );
          if (!activa) return;

          if (filtro?.valor) {
            const guardado = JSON.parse(filtro.valor);
            if (
              typeof guardado.busqueda === 'string' &&
              Array.isArray(guardado.selectedTipos)
            ) {
              const tiposGuardados = guardado.selectedTipos.filter((tipo) =>
                TIPOS.some((opcion) => opcion.id === tipo)
              );
              busquedaRef.current = guardado.busqueda;
              selectedTiposRef.current = tiposGuardados;
              setBusqueda(guardado.busqueda);
              setSelectedTipos(tiposGuardados);
            }
          } else {
            busquedaRef.current = '';
            selectedTiposRef.current = tiposPredeterminados;
            setBusqueda('');
            setSelectedTipos(tiposPredeterminados);
          }
          filtroInicializadoRef.current = true;
          setFiltroCargado(true);
        } catch (error) {
          if (activa) {
            setFiltroCargado(true);
            Alert.alert('Error', `No se pudo cargar el filtro de suministros. ${error.message}`);
          }
        }
      };

      cargarFiltro();

      return () => {
        activa = false;
        if (filtroInicializadoRef.current) {
          const valor = JSON.stringify({
            busqueda: busquedaRef.current,
            selectedTipos: selectedTiposRef.current,
          });
          const tablaId = modoSeleccion
            ? FILTRO_SUMINISTROS_SELECCION_ID
            : FILTRO_SUMINISTROS_ID;
          actualizarFiltro(db, tablaId, 'suministros', valor).catch((error) => {
            Alert.alert('Error', `No se pudo guardar el filtro de suministros. ${error.message}`);
          });
        }
      };
    }, [db, modoSeleccion])
  );

  useEffect(() => {
    let cancelado = false;
    const cargar = async () => {
      if (!descripcionItem) {
        setComponentesSemielaborado([]);
        return;
      }
      const tipo = String(descripcionItem.tiporecurso || '').toUpperCase();
      if (tipo.includes('SEMIELAB') || tipo.includes('JUEGO')) {
        try {
          const comps = await obtenerComponentesSuministro(db, descripcionItem.IDRecurso);
          if (!cancelado) setComponentesSemielaborado(comps || []);
        } catch (e) {
          if (!cancelado) setComponentesSemielaborado([]);
        }
      } else {
        setComponentesSemielaborado([]);
      }
    };
    cargar();
    return () => { cancelado = true; };
  }, [descripcionItem, db]);

  useEffect(() => {
    if (!filtroCargado) return undefined;
    let cancelado = false;

    const cargar = async () => {
      try {
        const [primeros, cantidad] = await Promise.all([
          obtenerSuministros(db, PAGE_SIZE, 0, busqueda, selectedTipos),
          contarSuministros(db, busqueda, selectedTipos),
        ]);
        if (cancelado) return;
        setErrorCarga('');
        setSuministros(primeros);
        setTotal(cantidad);
        setOffset(primeros.length);
      } catch (error) {
        if (!cancelado) {
          setErrorCarga(error.message);
          Alert.alert(
            'Error',
            `No se pudieron cargar los suministros. ${error.message}`
          );
        }
      }
    };

    cargar();

    return () => {
      cancelado = true;
    };
  }, [db, busqueda, selectedTipos, filtroCargado]);

  const cargarMas = async () => {
    if (cargandoMas || offset >= total) return;
    setCargandoMas(true);
    try {
      const siguientes = await obtenerSuministros(
        db,
        PAGE_SIZE,
        offset,
        busqueda,
        selectedTipos
      );
      setErrorCarga('');
      setSuministros((previos) => [...previos, ...siguientes]);
      setOffset((previo) => previo + siguientes.length);
    } catch (error) {
      setErrorCarga(error.message);
      Alert.alert(
        'Error',
        `No se pudieron cargar más suministros. ${error.message}`
      );
    } finally {
      setCargandoMas(false);
    }
  };

  const agregarSuministroPropio = () => {
    router.push('/AgregarSuministro');
  };


  const eliminarSuministro = async (suministro) => {    
    try {
      await db.runAsync(`DELETE FROM recursos WHERE IDRecurso = ?;`, [suministro.IDRecurso]);
      setDescripcionItem(null);
      Alert.alert('Éxito', `Fue eliminado el Suministro. ${suministro.Recurso}`);
    } catch (error) {
      const detalle = error instanceof Error ? error.message : JSON.stringify(error);
      Alert.alert('Error', `No se pudo eliminar el Suministro. ${detalle || String(error)}`);
    }
  }

  const seleccionarSuministro = async (suministro) => {
    suministro['MO'] = 0;
    suministro['EQ'] = 0;
    suministro['MA'] = 0;

    if (suministro.Tipo == 'S' || suministro.Tipo == 'J') {
      const recursos = await db.getAllAsync(
        `SELECT rc.Tipo, 
            SUM(rc.Precio * c.Norma) AS Subtotal
        FROM crecursos c
        LEFT JOIN recursos rn ON rn.IDRecurso = c.IDRecursoNorma
        LEFT JOIN recursos rc ON rc.IDRecurso = c.IDRecurso
        WHERE c.IDRecursoNorma = ?
        GROUP BY rc.Tipo
        `,
        [String(suministro.IDRecurso)]
      );

      recursos.map((rec) => {
        if (rec.Tipo == '2') {
          suministro['MO'] = rec.Subtotal;
        } else if (rec.Tipo == '3') {
          suministro['EQ'] = rec.Subtotal;
        } else if (rec.Tipo == '1') {
          suministro['MA'] = rec.Subtotal;
        }
      });
    } else if (suministro.Tipo == '1') {
      suministro['MA'] = suministro.Precio;
    } else {
      suministro = null;
    }

    setSelectedSuministro(suministro);
    router.back();
  };

  const renderSuministro = ({ item }) => {
    const onPress = modoSeleccion
      ? () => seleccionarSuministro(item)
      : undefined;

    return (
      <View style={{ position: 'relative' }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Seleccionar ${item.Recurso}, código ${item.IDRecurso}`}
          onPress={onPress}
          style={commonStyles.detallesItemContainer}
        >
          <View style={styles.supplyHeader}>
            <Text style={styles.supplyType}>
              {Number(item.PrecioPropio) === 1
                ? 'SUMINISTRO DE PRECIO PROPIO'
                : item.tiporecurso || 'SUMINISTRO'}
            </Text>
            <Text style={styles.supplyCode}>{item.IDRecurso}</Text>
          </View>
          <Text style={styles.supplyName}>
            {item.Recurso || '(Sin descripción)'}
          </Text>
          <Text style={styles.supplyDetails}>
            {`Precio: $${Number(item.Precio ?? 0).toFixed(2)} | Unidad: ${item.umedicion || item.UM || '—'} `}
            {Number(item.Peso) > 0 ? `  |  Peso: ${Number(item.Peso).toFixed(4)} kg` : ''}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ver descripción completa"
          onPress={() => setDescripcionItem(item)}
          style={{
            position: 'absolute',
            right: 8,
            bottom: 8,
            backgroundColor: '#4b86b4',
            borderRadius: 6,
            paddingHorizontal: 8,
            paddingVertical: 4,
          }}
        >
          <FontAwesome5 name="eye" size={12} color="#fff" />
        </Pressable>
      </View>
    );
  };

  return (
    <>
      <View style={styles.container}>
        <ScreenHeader
          title="SUMINISTROS"
          count={total}
          onBack={() => router.back()}
        />

        <View style={styles.searchContainer}>
          <FontAwesome5 name="search" size={16} color="#667085" />
          <TextInput
            accessibilityLabel="Buscar suministros"
            placeholder="Buscar por código, nombre o tipo..."
            value={busqueda}
            onChangeText={setBusqueda}
            style={styles.searchInput}
            autoCapitalize="none"
            returnKeyType="search"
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

        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 6,
            padding: 8,
          }}
        >
          {TIPOS.map((t) => {
            const active = selectedTipos.includes(t.id);
            return (
              <Pressable
                key={String(t.id)}
                onPress={() => {
                  setSelectedTipos((prev) =>
                    active
                      ? prev.filter((x) => x !== t.id)
                      : [...prev, t.id]
                  );
                }}
                style={{
                  paddingHorizontal: 10,
                  paddingVertical: 6,
                  borderRadius: 5,
                  backgroundColor: active ? '#4b86b4' : '#eee',
                }}
              >
                <Text
                  style={{
                    color: active ? '#fff' : '#333',
                    fontSize: 12,
                  }}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <FlatList
          data={suministros}
          keyExtractor={(item) => String(item.IDRecurso.toString())}
          renderItem={renderSuministro}
          onEndReached={cargarMas}
          onEndReachedThreshold={0.5}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.listContent}
          ListEmptyComponent={
            <Text style={styles.emptyText}>
              {errorCarga ||
                (busqueda
                  ? 'No se encontraron suministros.'
                  : 'No hay suministros disponibles.')}
            </Text>
          }
          ListFooterComponent={
            cargandoMas ? (
              <ActivityIndicator color="#4b86b4" style={styles.loading} />
            ) : null
          }
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Agregar suministro de precio propio"
        onPress={agregarSuministroPropio}
        style={commonStyles.buttonFlotante}
      >
        <FontAwesome5 name="plus" size={20} color="#fff" />
      </Pressable>
      {descripcionItem && (
        <Modal
          visible={!!descripcionItem}
          animationType="slide"
          transparent
          onRequestClose={() => setDescripcionItem(null)}
        >
          <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' }}>
            <View style={{ height: '90%', backgroundColor: '#fff', borderTopLeftRadius: 12, borderTopRightRadius: 12, padding: 16 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <Text style={{ fontSize: 16, fontWeight: 'bold' }}>Descripción completa</Text>
                <Pressable onPress={() => setDescripcionItem(null)}>
                  <FontAwesome5 name="times" size={18} color="#333" />
                </Pressable>
              </View>
              <Text style={{ fontSize: 13, color: '#555', marginBottom: 8 }}>
                {Number(descripcionItem.PrecioPropio) === 1
                  ? 'SUMINISTRO DE PRECIO PROPIO'
                  : descripcionItem.tiporecurso || 'SUMINISTRO'} · {descripcionItem.IDRecurso}
              </Text>
              <Text style={{ fontSize: 15, lineHeight: 22 }}>
                {descripcionItem.Recurso || '(Sin descripción)'}
              </Text>

               <Text style={{ fontSize: 14,  marginTop: 12 }}>
                {`Precio: $${Number(descripcionItem.Precio ?? 0).toFixed(2)} | Unidad: ${descripcionItem.umedicion || descripcionItem.UM || '—'} `}
                {Number(descripcionItem.Peso) > 0 ? `  |  Peso: ${Number(descripcionItem.Peso).toFixed(4)} kg` : ''}
              </Text>

              {componentesSemielaborado.length > 0 && (
                <View style={{ marginTop: 16 }}>
                  <Text style={{ fontSize: 14, fontWeight: 'bold', marginBottom: 8 }}>Componentes</Text>
                  {componentesSemielaborado.map((c, i) => (
                    <View key={i} style={{ paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#eee' }}>
                      <Text style={{ fontSize: 13, fontWeight: '600' }}>{c.Recurso || '(Sin descripción)'}</Text>
                      {Number(c.PrecioPropio) === 1 && (
                        <Text style={styles.ownPriceLabel}>SUMINISTRO DE PRECIO PROPIO</Text>
                      )}
                      <Text style={{ fontSize: 12, color: '#555' }}>
                        {c.IDRecurso} · Norma: {Number(c.Norma ?? 0).toFixed(4)} x {c.umedicion || c.UM || '—'}
                        {c.Precio ? ` · Precio: $${Number(c.Precio).toFixed(2)}` : ''}
                      </Text>
                    </View>
                  ))}
                </View>
              )}

              {Number(descripcionItem.PrecioPropio) === 1 && (
                
                <Pressable
                  onPress={() => eliminarSuministro(descripcionItem)} 
                  style={{
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: '#ff0000',
                    borderRadius: 5,
                    minHeight: 44,
                    paddingHorizontal: 14,
                    paddingVertical: 9, 
                    marginTop: 10           
                  }}
                >
                  <Text style={{color: '#fff'}}>Eliminar Suministro</Text>
                </Pressable>
              
              )}

              
             
            </View>
          </View>
        </Modal>
      )}
      </>
    );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 50,
    height: 50,
    borderRadius: 5,
    backgroundColor: '#4b86b4',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 999,
    elevation: 5,
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginHorizontal: 12,
    marginVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    backgroundColor: '#fff',
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
    color: '#222',
    fontFamily: 'FiraSans_400Regular',
  },
  listContent: {
    paddingHorizontal: 8,
    paddingBottom: 20,
  },
  supplyHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  supplyType: {
    flex: 1,
    color: '#4b86b4',
    fontSize: 12,
    fontWeight: '700',
  },
  ownPriceLabel: {
    color: '#192f6a',
    fontSize: 10,
    fontWeight: '700',
  },
  supplyCode: {
    color: '#666',
    fontSize: 12,
  },
  supplyName: {
    marginTop: 4,
    color: '#192f6a',
    fontSize: 15,
    fontWeight: '600',
  },
  supplyDetails: {
    marginTop: 4,
    color: '#555',
    fontSize: 12,
  },
  emptyText: {
    padding: 20,
    color: '#666',
    textAlign: 'center',
  },
  loading: {
    marginVertical: 16,
  },
});
