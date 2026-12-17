import { useState, useRef, useEffect, useCallback } from 'react';
import {
  View,
  StyleSheet,
  FlatList,
  Pressable
} from 'react-native';
import { Alert } from '../utils/notifications';
import { AppText as Text, AppTextInput as TextInput } from './AppText';

import { commonStyles } from '../styles/commonStyles.js';
import ScreenHeader from './ScreenHeader';
import { useSQLiteContext } from 'expo-sqlite';
import { FontAwesome5 } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { obtenerRenglonesFiltrados, contarRenglonesFiltrados, actualizarFiltro, eliminarFiltro } from '../db/database.js';
import { useSuministroSelection } from '../contexts/SuministroSelectionContext';
import { usePersistentListSearch } from '../utils/usePersistentListSearch';



const TABLA_ID = 'RC'; // esta pantalla filtra renglones constructivos
const LIMITE = 50;

export default function RenglonesScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [renglones, setRenglones] = useState([]);
  const [offset, setOffset] = useState(0);
  const [hayMas, setHayMas] = useState(true);
  const [todos, setTodos] = useState(0);
  const [cadenafiltro, setCadenafiltro] = useState([]);
  const [filtroVisible, setFiltroVisible] = useState(false);
  const cargandoRef = useRef(false);
  const consultaRef = useRef(0);
  const { setSelectedSuministro } = useSuministroSelection();
  const { busqueda, cambiarBusqueda, busquedaCargada } = usePersistentListSearch(
    db,
    TABLA_ID,
    'RC_SEARCH',
    'renglones'
  );

  const cargarInicial = useCallback(async (estaActiva = () => true) => {
    try {
      const [primeros, total, elFiltro] = await Promise.all([
        obtenerRenglonesFiltrados(db, TABLA_ID, LIMITE, 0, busqueda),
        contarRenglonesFiltrados(db, TABLA_ID, busqueda),
        db.getFirstAsync(
          'SELECT * FROM filtros WHERE tabla_id = ? ORDER BY id DESC LIMIT 1',
          TABLA_ID
        ),
      ]);
      if (!estaActiva()) return;

      setTodos(total);
      setRenglones(primeros);
      setOffset(primeros.length);
      setHayMas(primeros.length < total);
      setCadenafiltro(elFiltro?.filtro ?? '');
      setFiltroVisible(Boolean(elFiltro?.valor));
    } catch (error) {
      if (estaActiva()) {
        const detalle = error instanceof Error ? error.message : JSON.stringify(error);
        Alert.alert('Error', `No se pudieron cargar los renglones. ${detalle || String(error)}`);
      }
    }
  }, [db, busqueda]);

  useEffect(() => {
    if (!busquedaCargada) return undefined;
    let estaActiva = true;
    const consultaId = ++consultaRef.current;
    cargandoRef.current = false;
    setOffset(0);
    setHayMas(false);
    cargarInicial(() => estaActiva && consultaId === consultaRef.current);
    return () => {
      estaActiva = false;
      if (consultaId === consultaRef.current) consultaRef.current += 1;
    };
  }, [busquedaCargada, cargarInicial]);

  const cargarMas = async () => {
    if (cargandoRef.current || !hayMas || !busquedaCargada) return;
    const consultaId = consultaRef.current;
    cargandoRef.current = true;
    try {
      const nuevos = await obtenerRenglonesFiltrados(db, TABLA_ID, LIMITE, offset, busqueda);
      if (consultaId !== consultaRef.current) return;
      setRenglones(prev => [...prev, ...nuevos]);
      setOffset(prev => prev + nuevos.length);
      setHayMas(offset + nuevos.length < todos);
    } catch (error) {
      if (consultaId === consultaRef.current) {
        const detalle = error instanceof Error ? error.message : JSON.stringify(error);
        Alert.alert('Error', `No se pudieron cargar más renglones. ${detalle || String(error)}`);
      }
    } finally {
      if (consultaId === consultaRef.current) cargandoRef.current = false;
    }
  };

  const abrirModalDetalles = (item) => {
    setSelectedSuministro(null);
    router.push({
      pathname: '/DetalleRenglon',
      params: { id: String(item.IDRVariante) },
    });
  }

  const eliminarelFiltro = async () => {
    try {
      await eliminarFiltro(db, TABLA_ID);
      await cargarInicial();
    } catch (error) {
      const detalle = error instanceof Error ? error.message : JSON.stringify(error);
      Alert.alert('Error', `No se pudo eliminar el filtro. ${detalle || String(error)}`);
    }
  };
  
  return (
    <View style={styles.contentContainer}>
      <ScreenHeader
        title="RENGLONES CONSTRUCTIVOS"
        count={todos}
        onBack={() => router.back()}
      />
      <View style={styles.searchContainer}>
        <FontAwesome5 name="search" size={16} color="#667085" />
        <TextInput
          accessibilityLabel="Buscar renglones"
          placeholder="Buscar renglones..."
          value={busqueda}
          onChangeText={cambiarBusqueda}
          style={styles.searchInput}
          autoCapitalize="none"
          returnKeyType="search"
          editable={busquedaCargada}
        />
        {!!busqueda && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Limpiar búsqueda"
            onPress={() => cambiarBusqueda('')}
            hitSlop={8}
          >
            <FontAwesome5 name="times-circle" size={17} color="#667085" />
          </Pressable>
        )}
      </View>
      <View style={styles.quickAccessContainer}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ir a Secciones"
          onPress={() => router.push('/Secciones')}
          style={styles.quickAccessButton}
        >
          <FontAwesome5 name="th-large" size={16} color="#192f6a" />
          <Text style={styles.quickAccessText} numberOfLines={1} adjustsFontSizeToFit>
            Secciones
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ir a Capítulos"
          onPress={() => router.push('/Capitulos')}
          style={styles.quickAccessButton}
        >
          <FontAwesome5 name="book" size={16} color="#192f6a" />
          <Text style={styles.quickAccessText} numberOfLines={1} adjustsFontSizeToFit>
            Capítulos
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Ir a Subcapítulos"
          onPress={() => router.push('/SubCapitulos')}
          style={styles.quickAccessButton}
        >
          <FontAwesome5 name="folder-open" size={16} color="#192f6a" />
          <Text style={styles.quickAccessText} numberOfLines={1} adjustsFontSizeToFit>
            Subcapítulos
          </Text>
        </Pressable>
      </View>
      {filtroVisible
        ?
          <View style={{flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', paddingRight: 30}}   >
            <Text style={commonStyles.headerFiltro}>
              Filtrados por {cadenafiltro}
            </Text>
            <Pressable  onPress={() => eliminarelFiltro()} style={{paddingTop: 5, }}>
            <FontAwesome5 name="trash" size={12} color="red" />
          </Pressable>
          </View>
        :
          <Text style={commonStyles.headerFiltro}>Se muestran 'Todos los Renglones Constructivos'</Text>
      }
      {busquedaCargada && renglones.length === 0 ?
        <View style={{flexDirection: 'column', textAlign: 'center', alignItems: 'center'}}>
           <FontAwesome5 style={{ color: '#192f6a',marginLeft: 15,fontWeight: 'bold', textAlign: 'center'}} name="exclamation-triangle" size={50} color="#192f6a" />
          <Text style={{ color: '#192f6a',marginLeft: 15,fontWeight: 'bold', textAlign: 'center'}}>
            ATENCIÓN!
          </Text>
          <Text style={{ color: '#192f6a',marginLeft: 15, textAlign: 'center'}}>
          NO SE ENCONTRARON RENGLONES CONSTRUCTIVOS.
          </Text>
       </View>
      : 
      ''
      
      }
    <FlatList
      style={{ paddingHorizontal: 5}}
      data={renglones}
      keyExtractor={(item) => item.IDRVariante.toString()}
      renderItem={({ item }) => (
        <View style={commonStyles.detallesItemContainer}>

          <Pressable              
            onPress={() => abrirModalDetalles(item)}
          >          
            <Text style={commonStyles.campoCodigo2}>
                {item.SobreGrupo}  | {item.Grupo}  | {item.SubGrupo} 
              </Text> 
            <View style={{flexDirection: 'row', alignItems: 'flex-start'}}>
              <Text style={[commonStyles.campoCodigo,{ color: '#192f6a'}]}>{item.IDRVariante}  <Text style={{fontWeight:'400', color:'black'}}>{item.RVariante}</Text></Text>
            </View>            
          </Pressable>   


         
          
        </View>
      )}
      onEndReached={cargarMas}
      onEndReachedThreshold={0.5}
      initialNumToRender={10}
      maxToRenderPerBatch={10}
      windowSize={5}
      removeClippedSubviews
    />

    </View>



    
  );
}

const styles = StyleSheet.create({
 container: { flex: 1,  backgroundColor: '#fff' },
  headerContainer: {
    padding: 16,
    backgroundColor: '#4b86b4',
    marginBottom: 16,
    borderRadius: 10,
  }, detallesItemContainer: {
    backgroundColor: '#fff',
    borderRadius: 5,
    paddingHorizontal: 10,
    margin: 5,
},
  contentContainer: {
    flex: 1,
    backgroundColor: 'white',
    marginTop: 10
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
  quickAccessContainer: {
    flexDirection: 'row',
    gap: 8,
    marginHorizontal: 12,
    marginBottom: 8,
  },
  quickAccessButton: {
    flex: 1,
    minWidth: 0,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderWidth: 1,
    borderColor: '#abcdf3',
    borderRadius: 8,
    backgroundColor: '#f2f6fb',
  },
  quickAccessText: {
    color: '#192f6a',
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  searchInput: {
    flex: 1,
    minHeight: 44,
    color: '#222',
    fontFamily: 'FiraSans_400Regular',
  },
  logo: {
    width: 50,
    height: 50,
    
  },
  gradienteResumenContainerFichas: {
    alignItems: 'center',
    backgroundColor: '#f2f2f2', 
    borderRadius: 5,
    padding: 5,
    width: '40%',
    marginBottom: 5,
    overflow: 'hidden',
    flexShrink: 1,
    marginHorizontal: 20
  },
  itemContainer: {
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    marginBottom: 12,
  },
  botonesCabecera: {
    flexDirection: 'row',
    marginTop: 8,
    justifyContent: 'space-between',
    width: '100%',
  },
  botonesContainer: {
    flexDirection: 'row',
    marginTop: 8,
    justifyContent: 'flex-end',
    width: '100%',
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#4b86b4',
    borderRadius: 5,
    padding: 5,
  },
  modalOverlay: {
    flex:1,
    backgroundColor: 'rgba(0,0,0,0.5)', // Semi transparente para modal
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  modalContainer: {
    backgroundColor: 'white',
    borderRadius: 8,
    width: '100%',
    maxHeight: '85%',
    padding: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 12,
    textAlign: 'center',
  },
  label: {
    fontSize: 16,
    marginBottom: 8,
  },
  pickerContainer: {
    marginBottom: 8,
  },
  pickerLabel: {
    paddingLeft: 4,
    color: 'gray'

  },
  pickerIOS: {
    height: 150,
  },
  pickerAndroid: {
    height: 50,
    width: '100%',
  },
  pickerContainer: {
    borderWidth: 1,
    borderColor: '#999',
    borderRadius: 6,
    marginBottom: 8,
    // ajusta padding si es necesario para que se vea bien
    overflow: 'hidden', // importante para que el borde redondeado funcione
  },

  texto: {
    fontFamily: 'FiraSans_400Regular',
    fontSize: 18,
  },
});
