import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ActivityIndicator,
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
  Image,
  Pressable,
  FlatList,
} from 'react-native';
import { Alert } from '../utils/notifications';
import Modal from './NotificationModal';
import { Swipeable, RectButton } from 'react-native-gesture-handler';
import DraggableFlatList from 'react-native-draggable-flatlist';
import { Picker as NativePicker } from '@react-native-picker/picker';
import { AppText as Text, AppTextInput as TextInput, AppPicker as Picker } from './AppText';

import { commonStyles } from '../styles/commonStyles.js';
import ScreenHeader from './ScreenHeader';
import { useSQLiteContext } from 'expo-sqlite';
import { FontAwesome5 } from '@expo/vector-icons';
import { useLocalSearchParams, Link, useRouter } from 'expo-router';
import { useLicencia, LICENCIA_ESTADOS } from '../contexts/LicenciaContext.js';
import { useObjetoSelection } from '../contexts/ObjetoSelectionContext';
import {
  obtenerRenglonesFiltrados,
  contarRenglonesFiltrados,
  eliminarFiltro,
  actualizarFiltro,
  obtenerDetallesDelRenglon,
  obtenerObras,
  obtenerObraActiva,
  establecerObraActiva,
  obtenerObjetosdeobras,
  obtenerObjetosDeObra,
  guardarDatosObjetoDeObra,
  obtenerObjetodeobraActivo,
  establecerObjetodeobraActivo, // ✅ FIX 6: import que faltaba
  agregarRCalObra,
  obtenerRenglonesAsignados,
  eliminarObjetosDeLaObra,
  eliminarRenglonAsignado,
  actualizarOrdenRenglon,
  reordenarRenglones,
  actualizarRenglonObra,
  actualizarPrecioObra,
  actualizarImportesPartidasDesdeListado,
  agregarRenglonesCalObraEnLote,
} from '../db/database.js';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import * as DocumentPicker from 'expo-document-picker';
import PizZip from 'pizzip';
import { Buffer } from 'buffer';

global.Buffer = global.Buffer || Buffer;

const TABLA_ID = 'RC';
const LIMITE = 50;

export default function PreliminaresScreen() {
  const { obraId } = useLocalSearchParams();
  const db = useSQLiteContext();
  const idObra = Array.isArray(obraId) ? obraId[0] : obraId;
  const router = useRouter();
  const [laObra, setLaObra] = useState({});
  const [renglones, setRenglones] = useState([]);
  const [renglonesAsignados, setRenglonesAsignados] = useState([]);
  const [objetosDeObra, setObjetosDeObra] = useState([]);
  const [unidadesMedidaObjeto, setUnidadesMedidaObjeto] = useState([]);
  const [modalDatosObjetoVisible, setModalDatosObjetoVisible] = useState(false);
  const [objetoDatos, setObjetoDatos] = useState(null);
  const [cantidadObjeto, setCantidadObjeto] = useState('1');
  const [unidadObjeto, setUnidadObjeto] = useState('u');
  const [objetodeobraExportar, setObjetodeobraExportar] = useState(null);
  const totalesPorObjeto = useMemo(() => {
    const totales = new Map();
    for (const r of renglonesAsignados) {
      const objetoId = String(r.objetodeobra_id ?? 'default');
      const precio = r.IDRecurso
        ? Number(r.precioRecurso ?? r.precio ?? 0)
        : Number(r.precio ?? 0);
      const costo = (precio * Number(r.cantidad ?? 0)) || 0;
      totales.set(objetoId, (totales.get(objetoId) ?? 0) + costo);
    }
    return totales;
  }, [renglonesAsignados]);

   // Función para determinar si las características premium están deshabilitadas
    const isPremiumDisabled = () => {
      switch (licenciaEstado) {
        case LICENCIA_ESTADOS.SIN_LICENCIA:
        case LICENCIA_ESTADOS.TRIAL_VENCIDA:
        case LICENCIA_ESTADOS.ORIGINAL_VENCIDA:
        case LICENCIA_ESTADOS.ERROR:
          return true;
        case LICENCIA_ESTADOS.TRIAL_ACTIVA:
        case LICENCIA_ESTADOS.ORIGINAL_ACTIVA:
          return false;
        default:
          return true;
      }
    };

  const costoTotalObra = useMemo(
    () => [...totalesPorObjeto.entries()].reduce((total, [objetoId, precio]) => {
      const objeto = objetosDeObra.find(
        (item) => String(item.objetodeobra_id) === objetoId
      );
      return total + precio * Number(objeto?.cantidad ?? 1);
    }, 0),
    [totalesPorObjeto, objetosDeObra]
  );
  const [renglonesOrdenados, setRenglonesOrdenados] = useState([]);
  const [offset, setOffset] = useState(0);
  const [cargando, setCargando] = useState(false);
  const [cargandoPreliminares, setCargandoPreliminares] = useState(true);
  const cargaInicialIdRef = useRef(0);
  const [objetosColapsados, setObjetosColapsados] = useState(() => new Set());
  const [hayMas, setHayMas] = useState(true);
  const [todos, setTodos] = useState(0);
  const [filtro, setFiltro] = useState('');
  const [cadenafiltro, setCadenafiltro] = useState([]);
  const [modalCambiarOOVisible, setModalCambiarOOVisible] = useState(false);
  const [itemACambiar, setItemACambiar] = useState(null);
  const [objetoDestino, setObjetoDestino] = useState('');
  const { lalicencia, licenciaEstado } = useLicencia();
  const { selectedObjeto, setSelectedObjeto } = useObjetoSelection();
  const [objetoOrigenParaCambio, setObjetoOrigenParaCambio] = useState(null);
  const cambiandoObjetoRef = useRef(false);
  const [modoReducido, setModoReducido] = useState(false);

  const cambiarObjetoDeObra = async (item) => {
    if (!item.objetodeobra_id) {
      Alert.alert('Error', 'Este renglón no tiene un objeto de obra asignado.');
      return;
    }
    setSelectedObjeto(null);
    setObjetoOrigenParaCambio(String(item.objetodeobra_id));
    router.push({ pathname: '/Objetos', params: { seleccion: 'true', origen: 'preliminares' } });
  };

  const activarObra = async (id) => {
    try {
      await establecerObraActiva(db, id);
    } catch (error) {
      const detalle = error instanceof Error ? error.message : JSON.stringify(error);
      Alert.alert('Error', `No se pudo activar la obra. ${detalle || String(error)}`);
    }
  };
  const [modalDetalleVisible, setModalDetalleVisible] = useState(false);
  const [modalagregarAObraVisible, setModalagregarAObraVisible] = useState(false);
  const [modalVisible, setModalVisible] = useState(false);
  const [exportacionVisible, setExportacionVisible] = useState(false);
  const [exportando, setExportando] = useState(false);
  const [exportacionmensaje, setExportacionmensaje] = useState('');
  const [exportacionError, setExportacionError] = useState('');
  const [exportacionMensaje, setExportacionMensaje] = useState('');
  const [objetoExportando, setObjetoExportando] = useState(null);
  const [importando, setImportando] = useState(false);
  const [importModalVisible, setImportModalVisible] = useState(false);
  const [objetoImportando, setObjetoImportando] = useState(null);
  const [modalSeleccionarObjetoImportarVisible, setModalSeleccionarObjetoImportarVisible] = useState(false);
  const [filtroVisible, setFiltroVisible] = useState(false);
  const [elementoSeleccionado, setElementoSeleccionado] = useState(null);
  const [detallesRenglon, setDetallesRenglon] = useState(null);
  const [obras, setObras] = useState(null);
  const [obra_id, setObra_id] = useState(null);
  const [objetosdeobras, setObjetosdeobras] = useState(null);
  const [objetodeobra_id, setObjetodeobra_id] = useState(null);
  const [cantidad, setcantidad] = useState('1');
  const [ordenCambiado, setOrdenCambiado] = useState(false);
  const filtroRef = useRef(null);
  const swipeableRefs = useRef(new Map());

  const cargarObjetosDeObra = useCallback(async (id = laObra?.id) => {
    if (id == null) {
      setObjetosDeObra([]);
      return;
    }
    try {
      setObjetosDeObra(await obtenerObjetosDeObra(db, id));
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      Alert.alert('Error', `No se pudieron cargar los objetos de la obra. ${detalle}`);
    }
  }, [db, laObra?.id]);

  useEffect(() => {
    let activa = true;
    db.getAllAsync(
      `SELECT um, unidadmedida, umedicion
       FROM unidadesmedidas
       ORDER BY unidadmedida COLLATE NOCASE, um`
    ).then((unidades) => {
      if (activa) setUnidadesMedidaObjeto(unidades);
    }).catch((error) => {
      if (activa) {
        const detalle = error instanceof Error ? error.message : String(error);
        Alert.alert('Error', `No se pudieron cargar las unidades de medida. ${detalle}`);
      }
    });
    return () => {
      activa = false;
    };
  }, [db]);

  useEffect(() => {
    cargarObjetosDeObra();
  }, [cargarObjetosDeObra, renglonesAsignados]);

  const renglonesVisibles = useMemo(() => {
    return renglonesAsignados.filter((item, index) => {
      const objetoId = String(item.objetodeobra_id ?? 'default');
      const esCabecera = index === 0
        || String(renglonesAsignados[index - 1].objetodeobra_id ?? 'default') !== objetoId;
      return esCabecera || !objetosColapsados.has(objetoId);
    });
  }, [renglonesAsignados, objetosColapsados]);

  const alternarObjetoColapsado = (objetoId) => {
    const clave = String(objetoId ?? 'default');
    setObjetosColapsados((actuales) => {
      const siguientes = new Set(actuales);
      if (siguientes.has(clave)) siguientes.delete(clave);
      else siguientes.add(clave);
      return siguientes;
    });
  };

  const handleReordenarRenglones = async (nuevosRenglones) => {
    try {
      setRenglonesOrdenados(nuevosRenglones);
      setOrdenCambiado(true);
      
      // Actualizar órdenes en la base de datos
      const actualizaciones = nuevosRenglones.map((renglon, index) => ({
        id: renglon.asignacion_id,
        orden: index + 1
      }));
      
      await reordenarRenglones(db, idObra, actualizaciones);
      
      // Recargar los renglones asignados
      const actualizados = await obtenerRenglonesAsignados(db, idObra);
      
      setRenglonesAsignados(actualizados);
      setRenglonesOrdenados(actualizados);
      setOrdenCambiado(false);

      
      Alert.alert('Éxito', 'Orden de renglones actualizado correctamente.');
    } catch (error) {
      setOrdenCambiado(false);
      Alert.alert('Error', 'No se pudo actualizar el orden de los renglones.');
    }
  };

  const handleRevertirOrden = async () => {
    try {
      setOrdenCambiado(true);
      const actualizados = await obtenerRenglonesAsignados(db, idObra);
      setRenglonesAsignados(actualizados);
      setRenglonesOrdenados(actualizados);
      setOrdenCambiado(false);
      Alert.alert('Éxito', 'Orden revertido al original.');
    } catch (error) {
      setOrdenCambiado(false);
      Alert.alert('Error', 'No se pudo revertir el orden.');
    }
  };

  const cargarInicial = useCallback(
    async (estaActiva = () => true) => {
      const cargaId = ++cargaInicialIdRef.current;
      setCargandoPreliminares(true);
      try {
        const primeros = await obtenerRenglonesFiltrados(db, TABLA_ID, LIMITE, 0);
        
        const total = await contarRenglonesFiltrados(db, TABLA_ID);
        const elFiltro = await db.getFirstAsync(
          'SELECT * FROM filtros WHERE tabla_id = ? ORDER BY id DESC LIMIT 1',
          TABLA_ID
        );
        const obra = idObra
          ? await db.getFirstAsync('SELECT * FROM obras WHERE id = ?', idObra)
          : await obtenerObraActiva(db);
        const asignados =
          obra?.id != null ? await obtenerRenglonesAsignados(db, obra.id) : [];
        if (!estaActiva()) return;
       
        setLaObra(obra ?? {});
        setTodos(total);
        setRenglones(primeros);

        setOffset(primeros.length);
        setHayMas(primeros.length < total);
        setCadenafiltro(elFiltro?.filtro ?? '');
        setFiltroVisible(Boolean(elFiltro?.valor));
        setRenglonesAsignados(asignados);

       

      } catch (error) {
        if (estaActiva()) {
          const detalle = error instanceof Error ? error.message : JSON.stringify(error);
          Alert.alert(
            'Error',
            `No se pudieron cargar los preliminares. ${detalle || String(error)}`
          );
        }
      } finally {
        if (estaActiva() && cargaId === cargaInicialIdRef.current) {
          setCargandoPreliminares(false);
        }
      }
    },
    [db, idObra]
  );

  // Cuando se selecciona un objeto de obra desde ObjetosScreen (modo selección)
  useEffect(() => {
    if (!selectedObjeto || !objetoOrigenParaCambio || cambiandoObjetoRef.current) return;
    cambiandoObjetoRef.current = true;

    const cambiarTodosRCaNuevoObjeto = async () => {
      try {
        const idObra = obra_id ?? laObra?.id;
        if (!idObra) {
          Alert.alert('Error', 'No se pudo identificar la obra activa.');
          setSelectedObjeto(null);
          setObjetoOrigenParaCambio(null);
          return;
        }
        await db.withTransactionAsync(async () => {
          await db.runAsync(
            'UPDATE listadodecantidades SET objetodeobra_id = ? WHERE obra_id = ? AND objetodeobra_id = ?',
            selectedObjeto.id,
            idObra,
            objetoOrigenParaCambio
          );
          await db.runAsync(
            `DELETE FROM obra_objetosdeobras
             WHERE obra_id = ? AND objetodeobra_id = ?
               AND NOT EXISTS (
                 SELECT 1
                 FROM listadodecantidades
                 WHERE listadodecantidades.obra_id = ?
                   AND listadodecantidades.objetodeobra_id = ?
               )`,
            idObra,
            objetoOrigenParaCambio,
            idObra,
            objetoOrigenParaCambio
          );
        });
        const asignados = await obtenerRenglonesAsignados(db, idObra);
        setRenglonesAsignados(asignados);
        setSelectedObjeto(null);
        setObjetoOrigenParaCambio(null);
        Alert.alert(
          'Éxito',
          'Todos los renglones se cambiaron al nuevo objeto de obra.'
        );
      } catch (e) {
        const detalle = e instanceof Error ? e.message : String(e);
        Alert.alert('Error', `No se pudieron cambiar los renglones. ${detalle}`);
        setSelectedObjeto(null);
        setObjetoOrigenParaCambio(null);
      } finally {
        cambiandoObjetoRef.current = false;
      }
    };

    cambiarTodosRCaNuevoObjeto();
  }, [selectedObjeto, objetoOrigenParaCambio, db, laObra?.id]);

  // Siempre recargar al entrar a la pantalla (useFocusEffect)
  useFocusEffect(
    useCallback(() => {
      let estaActiva = true;
      cargarInicial(() => estaActiva);

      return () => {
        estaActiva = false;
      };
    }, [cargarInicial])
  );

  const cargarMas = async () => {
    if (cargando || !hayMas) return;
    setCargando(true);
    try {
      const nuevos = await obtenerRenglonesFiltrados(db, TABLA_ID, LIMITE, offset);
      setRenglones((prev) => [...prev, ...nuevos]);
      setOffset((prev) => prev + nuevos.length);
      setHayMas(offset + nuevos.length < todos);
    } catch (error) {
      const detalle = error instanceof Error ? error.message : JSON.stringify(error);
      Alert.alert(
        'Error',
        `No se pudieron cargar más renglones. ${detalle || String(error)}`
      );
    } finally {
      setCargando(false);
    }
  };

  const eliminarelFiltro = async () => {
    await eliminarFiltro(db, TABLA_ID);
    cargarInicial();
  };

  const handleFiltrar = async () => {
    await actualizarFiltro(db, TABLA_ID, '*', filtro);
    setModalVisible(false);
    cargarInicial();
  };

  function limpiarCampos() {
    setFiltro('');
  }

  function abrirModalFiltrado() {
    limpiarCampos();
    setModalVisible(true);
  }

  function toggleModoReducido() {
    setModoReducido((prev) => !prev);
  }

  const ponerActivaLaObrayObjetodeobra = async (obraId, elObjetodeobra) => {
    setObra_id(obraId);
    setObjetodeobra_id(elObjetodeobra);
  };

  const agregarAObra = async () => {
    const lasObras = await obtenerObras(db);
    setObras(lasObras);
    const obra_activa = await obtenerObraActiva(db);

    const objetodeobra_activo = await obtenerObjetodeobraActivo(db);

    const losobjetosdeobras = await obtenerObjetosdeobras(db);
    setObjetosdeobras(losobjetosdeobras);

    await ponerActivaLaObrayObjetodeobra(
      laObra.id ?? obra_activa?.id ?? lasObras[0]?.id,
      objetodeobra_activo?.objetodeobra_activo ?? losobjetosdeobras[0]?.id
    );

   // setModalAgregarAObraVisible(true);
  };

  const abrirModalDetalles = async (item) => {
    setElementoSeleccionado(item);
    const losDetalles = await obtenerDetallesDelRenglon(db, item.IDRVariante);
    setDetallesRenglon(losDetalles);
    setModalDetalleVisible(true);
  };

  // ✅ FIX 7: al cambiar de obra, recarga los objetos de esa obra
  const actualizarObraId = async (value) => {
    await establecerObraActiva(db, value);
    setObra_id(value);
    try {
      const losobjetos = await obtenerObjetosdeobras(db);
      setObjetosdeobras(losobjetos);
      setObjetodeobra_id(losobjetos?.[0]?.id ?? null);
    } catch (error) {
      Alert.alert('Error', 'No se pudieron cargar los objetos de la obra.');
    }
  };

  const actualizarObjetodeobraId = async (value) => {
    await establecerObjetodeobraActivo(db, value);
    setObjetodeobra_id(value);
  };

  const abrirDatosObjetoDeObra = (objeto) => {
    setObjetoDatos(objeto);
    setCantidadObjeto(String(objeto.cantidad ?? 1));
    setUnidadObjeto(String(objeto.um ?? 'u'));
    setModalDatosObjetoVisible(true);
  };

  const cerrarDatosObjetoDeObra = () => {
    setModalDatosObjetoVisible(false);
    setObjetoDatos(null);
  };

  const guardarDatosDelObjetoDeObra = async () => {
    const cantidadNormalizada = Number(cantidadObjeto.trim().replace(',', '.'));
    if (!Number.isFinite(cantidadNormalizada) || cantidadNormalizada <= 0) {
      Alert.alert('Validación', 'La cantidad del objeto debe ser mayor que cero.');
      return;
    }
    if (!unidadesMedidaObjeto.some((unidad) => String(unidad.um) === String(unidadObjeto))) {
      Alert.alert('Validación', 'Seleccione una unidad de medida válida.');
      return;
    }
    if (laObra?.id == null || objetoDatos?.objetodeobra_id == null) {
      Alert.alert('Error', 'No se pudo identificar la obra o el objeto seleccionado.');
      return;
    }

    try {
      await guardarDatosObjetoDeObra(
        db,
        laObra.id,
        objetoDatos.objetodeobra_id,
        cantidadNormalizada,
        String(unidadObjeto)
      );
      await actualizarImportesPartidasDesdeListado(db, laObra.id);
      await cargarObjetosDeObra(laObra.id);
      cerrarDatosObjetoDeObra();
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      Alert.alert('Error', `No se pudieron guardar los datos del objeto. ${detalle}`);
    }
  };

  function handleCancelar() {
    limpiarCampos();
    setModalVisible(false);
    setModalDetalleVisible(false);
    //setModalAgregarAObraVisible(false);
  }

  function handleCancelarAgregandoAObra() {
    //setModalAgregarAObraVisible(false);
  }

  // ✅ FIX 8: firma de agregarRCalObra unificada con la del import
  // (db, obraId, etapa, objetodeobraId, IDRVariante, cantidad, precio, observaciones)
  const handleAgregarRCalObra = async () => {
    if (obra_id == null || objetodeobra_id == null) {
      Alert.alert(
        'Validación',
        'Seleccione una obra y un objeto de obra antes de continuar.'
      );
      return;
    }

    try {
      await agregarRCalObra(
        db,
        obra_id,
        elementoSeleccionado.IDSubEtapa ?? '',
        objetodeobra_id,
        elementoSeleccionado.IDRVariante,
        cantidad,
        elementoSeleccionado.Precio,
        ''
      );
      if (String(obra_id) === String(laObra.id)) {
        setRenglonesAsignados(await obtenerRenglonesAsignados(db, obra_id));
      }
      //setModalAgregarAObraVisible(false);
      Alert.alert(
        'Renglón constructivo añadido',
        `Se añadió con éxito el renglón constructivo ${elementoSeleccionado.IDRVariante} a la obra.`
      );
      router.push('/Obras');
    } catch (error) {
      Alert.alert('Error', 'No se pudo asignar el renglón a la obra.');
    }
  };

  const confirmarEliminarObjetoDeObra = (objeto) => {
    const renglonesDelObjeto = renglonesAsignados.filter(
      (renglon) =>
        String(renglon.objetodeobra_id) === String(objeto.objetodeobra_id)
    ).length;

    Alert.alert(
      'Eliminar objeto de obra',
      `Se quitarán ${renglonesDelObjeto} renglón(es) de "${
        objeto.objetodeobra || 'Por defecto'
      }" de esta obra. Esta acción no elimina el objeto de obra del catálogo. ¿Deseas continuar?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar de la obra',
          style: 'destructive',
          onPress: async () => {
            try {
              await eliminarObjetosDeLaObra(db, laObra.id, objeto.objetodeobra_id);
              setRenglonesAsignados(await obtenerRenglonesAsignados(db, laObra.id));
            } catch (error) {
              Alert.alert(
                'Error',
                `No se pudo eliminar el objeto de obra de la obra. ${error.message}`
              );
            }
          },
        },
      ]
    );
  };

  const confirmarEliminarRenglon = (renglon) => {
    Alert.alert(
      'Eliminar renglón constructivo',
      `¿Deseas quitar el renglón ${renglon.IDRVariante} de esta obra?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            try {
              await eliminarRenglonAsignado(db, laObra.id, renglon.asignacion_id);
              setRenglonesAsignados(await obtenerRenglonesAsignados(db, laObra.id));
            } catch (error) {
              const detalle =
                error instanceof Error ? error.message : JSON.stringify(error);
              Alert.alert(
                'Error',
                `No se pudo eliminar el renglón de la obra. ${detalle || String(error)}`
              );
            }
          },
        },
      ]
    );
  };

  const actualizarNivel = async (orden, listadoId) =>{
    const resultado = await db.runAsync(`UPDATE listadodecantidades SET orden = ? WHERE id = ?`, [orden, listadoId]);
    return resultado;
  };

  const subirNivelRenglon = async (renglon) => {
    if(!renglon || !renglon.orden){
       Alert.alert('Error', 'No se pudo obtener el orden del renglón.');
       return;
    }
    if(renglon.orden == 1){
       Alert.alert('Error', 'No se puede subir el nivel porque ya es el primero.');
    } else {
    const orden = renglon.orden;
    const renglonanterior = await db.getFirstSync(
                                    'SELECT listadodecantidades.* FROM listadodecantidades WHERE obra_id = ? AND objetodeobra_id = ? AND  orden = ? ',
                                    [renglon.obra_id, renglon.objetodeobra_id, orden - 1]
                                  );
    
    if(!renglonanterior){
       Alert.alert('Error', 'No se encontró el renglón anterior.');
       return;
    }
    
    await actualizarNivel(orden, renglonanterior?.id);    
    await actualizarNivel((orden - 1), renglon.asignacion_id);    
    //swipeableRefs.current.get(String(renglon.asignacion_id))?.close();
    cargarInicial();
    /*
    Alert.alert(
      'Operación Exitosa',
      'Se subió el nivel del renglón con éxito',
      [{ text: 'OK' }]
    );
    */
   }
    
    return;
  };

  const bajarNivelRenglon = async (renglon) => {
    if(!renglon || !renglon.orden){
       Alert.alert('Error', 'No se pudo obtener el orden del renglón.');
       return;
    }
    const totalRenglones = await db.getFirstSync(
                                    'SELECT COUNT(id) AS total FROM listadodecantidades WHERE obra_id = ? AND objetodeobra_id = ? ',
                                    [renglon.obra_id, renglon.objetodeobra_id]
                                  );

    if(renglon.orden == totalRenglones.total){
       Alert.alert('Error', 'No se puede bajar el nivel porque ya es el último.');
    } else {
    const orden = renglon.orden;
    const renglonsiguiente = await db.getFirstSync(
                                    'SELECT listadodecantidades.* FROM listadodecantidades WHERE obra_id = ? AND objetodeobra_id = ? AND  orden = ? ',
                                    [renglon.obra_id, renglon.objetodeobra_id, orden + 1]
                                  );
    if(!renglonsiguiente){
       Alert.alert('Error', 'No se encontró el renglón siguiente.');
       return;
    }
    await actualizarNivel(orden, renglonsiguiente.id);
    await actualizarNivel(orden + 1, renglon.asignacion_id);
    //swipeableRefs.current.get(String(renglon.asignacion_id))?.close();
    cargarInicial();
    /*
     Alert.alert(
      'Operación Exitosa',
      'Se bajó el nivel del renglón con éxito',
      [{ text: 'OK' }]
    );
    */
   }
    
    return;

  };

  const desglozarRenglon = async (renglon) => {
    
    let IDDesglozar;
    let recursos;
    if(renglon.IDRecurso){ //desglozar el IDRecurso
      IDDesglozar = String(renglon.IDRecurso);
      recursos = await db.getAllAsync(                
        `SELECT rc.*, c.Norma, rt.tiporecurso, um.umedicion,
          (SELECT perfilsalarial.Incremento FROM perfilsalarial JOIN obras ON obras.perfilsalarial_id = perfilsalarial.IDPerfilSalarial JOIN generales ON generales.obra_activa = obras.id LIMIT 1) AS Incremento
          FROM crecursos c
          LEFT JOIN recursos rn ON rn.IDRecurso = c.IDRecursoNorma
          LEFT JOIN recursos rc ON rc.IDRecurso = c.IDRecurso          
          LEFT JOIN recursotipos rt ON rt.idtiporecurso = rc.Tipo 
          LEFT JOIN unidadesmedidas um ON um.um = rc.UM 
          WHERE c.IDRecursoNorma = ?
          `, [IDDesglozar]
        );      
    } else { //desglozar el IDRVariante   
      IDDesglozar = String(renglon.IDRVariante);
      recursos = await db.getAllAsync(
        ` SELECT crvariantes.norma, recursos.*, recursotipos.tiporecurso,  unidadesmedidas.umedicion,
          (SELECT perfilsalarial.Incremento FROM perfilsalarial JOIN obras ON obras.perfilsalarial_id = perfilsalarial.IDPerfilSalarial JOIN generales ON generales.obra_activa = obras.id LIMIT 1) AS Incremento
          FROM crvariantes 
          LEFT JOIN recursos ON recursos.IDRecurso = crvariantes.IDRecurso 
          LEFT JOIN recursotipos ON recursotipos.idtiporecurso = recursos.Tipo 
          LEFT JOIN unidadesmedidas ON unidadesmedidas.um = recursos.UM 
          WHERE crvariantes.IDRVariante = ?
          ORDER BY crvariantes.IDRecurso
        `, [IDDesglozar]
        );
    }
             
        if (recursos.length == 0){
           Alert.alert(
            'Descomposición Incompleta',
            'No es posible descomponer un Recurso Simple',
            [{ text: 'OK' }]
          );
          return;
        };



        let precio = 0;
        const materiales = [];
        recursos.forEach(rec => {  
          
          if(rec.Tipo == "1" || rec.Tipo == "S" || rec.Tipo == "J"){ 
            materiales.push(rec);
          }  else if(rec.Tipo == "2" || rec.Tipo == "N"){ 
            precio = precio + (rec.Precio * rec.Norma * rec.Incremento) ;
          } else {     
            precio = precio + (rec.Precio * rec.Norma);
          }              
        });  



         if (materiales.length == 0){
           Alert.alert(
            'Descomposición Incompleta',
            'No es posible descomponer un Recurso Simple',
            [{ text: 'OK' }]
          );
          return;
        };



        
        const obra_id = renglon.obra_id;
        const objetodeobra_id = renglon.objetodeobra_id;
        

       
        

        // Para el renglón actual ponerle sin materiales
        // primero hay que quitarle los materiales
        const precioActual = renglon.IDRecurso ? (renglon.precioRecurso ?? renglon.precio) : renglon.precio;
        const precioRecursoActual = renglon.IDRecurso ? renglon.precioRecurso : null;

        await actualizarRenglonObra(
          db,
          renglon.asignacion_id,
          renglon.obra_id,
          renglon.objetodeobra_id,
          renglon.IDSubEtapa,
          renglon.cantidad,
          precio,
          precio,
          `Recurso Descompuesto con ${materiales.length} Suministros`,
          renglon.IDRecurso,
          renglon.um,
          renglon.descripcion,
          0, // Sin Materiales
          false
        );
        // Marcar el renglón original como desglozado
        await db.runAsync(
          `UPDATE listadodecantidades SET desglozado = 1 WHERE id = ?`,
          renglon.asignacion_id
        );
        // Agregar los suministros a la lista de cantidades con padre_id
        const hijosCreados = [];
        for (const rec of materiales) {
            await agregarRCalObra(
              db,
              renglon.obra_id,
              renglon.IDSubEtapa,
              renglon.objetodeobra_id,
              renglon.IDRVariante,
              renglon.cantidad * rec.Norma,
              rec.Precio,
              rec.Precio, // precioRecurso
              null, // observaciones
              rec.IDRecurso,
              rec.UM,
              rec.Recurso,
              '1', // conMateriales
              null, // orden se calculará abajo
              false
            );
            // Obtener el ID del hijo recién creado (último insertado)
            const hijo = await db.getFirstAsync(
              `SELECT id FROM listadodecantidades 
               WHERE obra_id = ? AND objetodeobra_id = ? AND desglozado_padre_id IS NULL 
               ORDER BY id DESC LIMIT 1`,
              [renglon.obra_id, renglon.objetodeobra_id]
            );
            if (hijo?.id) {
              hijosCreados.push(hijo.id);
              await db.runAsync(
                `UPDATE listadodecantidades SET desglozado_padre_id = ? WHERE id = ?`,
                renglon.asignacion_id,
                hijo.id
              );
            }
        }
        // Recalcular órdenes: obtener todos los renglones del objetodeobra_id
        // y reasignar orden secuencial asegurando que padre e hijos queden juntos
        const todosRenglones = await db.getAllAsync(
          `SELECT id, desglozado, desglozado_padre_id, orden FROM listadodecantidades 
           WHERE obra_id = ? AND objetodeobra_id = ? 
           ORDER BY COALESCE(desglozado_padre_id, id) ASC, 
                    CASE WHEN desglozado = 1 THEN 0 ELSE 1 END ASC, 
                    orden ASC, id ASC`,
          [renglon.obra_id, renglon.objetodeobra_id]
        );
        let nuevoOrden = 0;
        for (const r of todosRenglones) {
          nuevoOrden++;
          await db.runAsync(
            `UPDATE listadodecantidades SET orden = ? WHERE id = ?`,
            [nuevoOrden, r.id]
          );
        }
        await actualizarImportesPartidasDesdeListado(db, renglon.obra_id);
        swipeableRefs.current.get(String(renglon.asignacion_id))?.close();
        cargarInicial();

       Alert.alert(
            'Descomposición Completada',
            `Recurso Descompuesto con ${materiales.length} Suministros`,
            [{ text: 'OK' }]
          );

    
    return;
  };



  
/*
  const exportarListado = async (destino) => {
    setExportando(true);
    setExportacionMensaje('');
    setExportacionError('');
    let renglonesExportar = [];

    if(objetodeobraExportar){
      renglonesExportar = renglonesAsignados.filter(
            (renglon) =>
              String(renglon.objetodeobra_id) === String(objetodeobraExportar)
          );
    } else {
      renglonesExportar = renglonesAsignados;
    }
       

    if (renglonesExportar.length === 0) {
      setExportacionError('Agrega renglones a la obra antes de generar el Excel.');
      setExportando(false);
      return;
    }

    try {
      const datos = [
        [
          'No.',
          'Etapa',
          'Código',
          'Suministro',
          'Descripción',
          'Cantidad',
          'Unidad Medida',
          'Precio',
          'CM',
          'Importe Total',
        ],
        ...renglonesExportar.map((renglon, index) => {
          const cantidadNum = Number(renglon.cantidad) || 0;
          const precio = Number(renglon.precio) || 0;
           
          return [
            index + 1,
            renglon.IDSubEtapa || '',
            renglon.IDRVariante || '',
            renglon.IDRecurso || '',
            renglon.IDRecurso
              ? `${renglon.suministro_nombre || ''}${Number(renglon.suministro_precio_propio) === 1 ? ' (SUMINISTRO DE PRECIO PROPIO)' : ''}`
              : renglon.RVariante,
            cantidadNum,
            renglon.IDRecurso ? renglon.suministro_unidad : renglon.umedicion,
            precio,
            '1',
            cantidadNum * precio,
          ];
        }),
        [],
      ];
      const escaparXml = (valor) =>
        String(valor).replace(/[<>&'"]/g, (caracter) => ({
          '<': '&lt;',
          '>': '&gt;',
          '&': '&amp;',
          "'": '&apos;',
          '"': '&quot;',
        })[caracter]);
      const filasXml = datos
        .map((fila, indiceFila) => {
          const celdasXml = fila
            .map((valor, indiceColumna) => {
              const referencia = `${String.fromCharCode(65 + indiceColumna)}${
                indiceFila + 1
              }`;
              if (typeof valor === 'number' && Number.isFinite(valor)) {
                return `<c r="${referencia}"><v>${valor}</v></c>`;
              }
              return `<c r="${referencia}" t="inlineStr"><is><t xml:space="preserve">${escaparXml(
                valor ?? ''
              )}</t></is></c>`;
            })
            .join('');
          return `<row r="${indiceFila + 1}">${celdasXml}</row>`;
        })
        .join('');

      const zip = new PizZip();
      zip.file(
        '[Content_Types].xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '</Types>'
      );
      zip.file(
        '_rels/.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          '</Relationships>'
      );
      zip.file(
        'xl/workbook.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<sheets><sheet name="Listado de cantidades" sheetId="1" r:id="rId1"/></sheets>' +
          '</workbook>'
      );
      zip.file(
        'xl/_rels/workbook.xml.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
          '</Relationships>'
      );
      zip.file(
        'xl/worksheets/sheet1.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
          `<sheetData>${filasXml}</sheetData></worksheet>`
      );
      const contenido = zip.generate({ type: 'base64', compression: 'DEFLATE' });
      const fecha = new Date().toISOString().slice(0, 10);
      const nombreArchivo = `Listado_de_cantidades_${fecha}.xlsx`;
      const tipoArchivo =
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      if (destino === 'guardar' && Platform.OS === 'android') {
        const permiso =
          await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!permiso.granted) {
          setExportacionError('No se seleccionó una carpeta para guardar el archivo.');
          return;
        }

        const uri = await FileSystem.StorageAccessFramework.createFileAsync(
          permiso.directoryUri,
          nombreArchivo,
          tipoArchivo
        );
        await FileSystem.writeAsStringAsync(uri, contenido, {
          encoding: FileSystem.EncodingType.Base64,
        });
        setExportacionMensaje('El archivo Excel se guardó en la carpeta seleccionada.');
        return;
      }

      const directorioCache = FileSystem.cacheDirectory;
      if (!directorioCache) {
        throw new Error('No está disponible la carpeta temporal para crear el archivo.');
      }
      const uri = `${directorioCache}${nombreArchivo}`;
      await FileSystem.writeAsStringAsync(uri, contenido, {
        encoding: FileSystem.EncodingType.Base64,
      });

      if (!(await Sharing.isAvailableAsync())) {
        throw new Error(
          'No hay una aplicación disponible para compartir o guardar el archivo.'
        );
      }
      await Sharing.shareAsync(uri, {
        mimeType: tipoArchivo,
        dialogTitle:
          destino === 'guardar'
            ? 'Guardar archivo de Excel'
            : 'Enviar listado de cantidades',
        UTI: 'org.openxmlformats.spreadsheetml.sheet',
      });
      setExportacionMensaje(
        destino === 'guardar'
          ? 'Se abrió el selector para guardar el archivo Excel.'
          : 'Se abrió el menú para compartir el archivo. Selecciona WhatsApp para enviarlo.'
      );
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      setExportacionError(`No se pudo generar o compartir el Excel. ${detalle}`);
    } finally {
      setExportando(false);
      setObjetodeobraExportar(null);
    }
  };
  */
  const exportarListado = async (destino) => {
    setExportando(true);
    setExportacionMensaje('');
    setExportacionError('');
    let renglonesExportar = [];

    if (objetodeobraExportar) {
      renglonesExportar = renglonesAsignados.filter(
        (renglon) =>
          String(renglon.objetodeobra_id) === String(objetodeobraExportar)
      );
    } else {
      renglonesExportar = renglonesAsignados;
    }

    if (renglonesExportar.length === 0) {
      setExportacionError('Agrega renglones a la obra antes de generar el Excel.');
      setExportando(false);
      return;
    }

    try {
      const datos = [
        [
          'No.',
          'Etapa',
          'Código',
          'Suministro',
          'Descripción',
          'Cantidad',
          'Unidad Medida',
          'Precio',
          'CM',
          'Importe Total',
        ],
        ...renglonesExportar.map((renglon, index) => {
          const cantidadNum = Number(renglon.cantidad) || 0;
          const precio = Number(renglon.precio) || 0;

          return [
            index + 1,
            renglon.IDSubEtapa || '',
            renglon.IDRVariante || '',
            renglon.IDRecurso || '',
            renglon.IDRecurso
              ? `${renglon.suministro_nombre || ''}${Number(renglon.suministro_precio_propio) === 1 ? ' (SUMINISTRO DE PRECIO PROPIO)' : ''}`
              : renglon.RVariante,
            cantidadNum,
            renglon.IDRecurso ? renglon.suministro_unidad : renglon.umedicion,
            precio,
            '1',
            cantidadNum * precio,
          ];
        }),
        [],
      ];

      // --- Tabla de cadenas compartidas ---
      const sharedStrings = [];
      const stringIndexMap = new Map();

      const obtenerIndiceCadena = (texto) => {
        const str = String(texto ?? '');
        if (stringIndexMap.has(str)) return stringIndexMap.get(str);
        const idx = sharedStrings.length;
        sharedStrings.push(str);
        stringIndexMap.set(str, idx);
        return idx;
      };

      const escaparXml = (valor) =>
        String(valor).replace(/[<>&'"]/g, (caracter) => ({
          '<': '&lt;',
          '>': '&gt;',
          '&': '&amp;',
          "'": '&apos;',
          '"': '&quot;',
        })[caracter]);

      // Generar filas XML: numéricos con <v>, texto con t="s" e índice
      const filasXml = datos
        .map((fila, indiceFila) => {
          const celdasXml = fila
            .map((valor, indiceColumna) => {
              const referencia = `${String.fromCharCode(65 + indiceColumna)}${indiceFila + 1}`;
              if (typeof valor === 'number' && Number.isFinite(valor)) {
                return `<c r="${referencia}"><v>${valor}</v></c>`;
              }
              const idx = obtenerIndiceCadena(valor);
              return `<c r="${referencia}" t="s"><v>${idx}</v></c>`;
            })
            .join('');
          return `<row r="${indiceFila + 1}">${celdasXml}</row>`;
        })
        .join('');

      // Generar sharedStrings.xml
      const sharedStringsXml =
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
        `count="${sharedStrings.length}" uniqueCount="${sharedStrings.length}">` +
        sharedStrings
          .map((s) => `<si><t xml:space="preserve">${escaparXml(s)}</t></si>`)
          .join('') +
        '</sst>';

      const zip = new PizZip();
      zip.file(
        '[Content_Types].xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '<Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/>' +
          '</Types>'
      );
      zip.file(
        '_rels/.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          '</Relationships>'
      );
      zip.file(
        'xl/workbook.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<sheets><sheet name="Listado de cantidades" sheetId="1" r:id="rId1"/></sheets>' +
          '</workbook>'
      );
      zip.file(
        'xl/_rels/workbook.xml.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
          '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/sharedStrings" Target="sharedStrings.xml"/>' +
          '</Relationships>'
      );
      zip.file('xl/sharedStrings.xml', sharedStringsXml);
      zip.file(
        'xl/worksheets/sheet1.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
          `<sheetData>${filasXml}</sheetData></worksheet>`
      );

      const contenido = zip.generate({ type: 'base64', compression: 'DEFLATE' });
      const fecha = new Date().toISOString().slice(0, 10);
      const nombreArchivo = `Listado_de_cantidades_${fecha}.xlsx`;
      const tipoArchivo =
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      if (destino === 'guardar' && Platform.OS === 'android') {
        const permiso =
          await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();
        if (!permiso.granted) {
          setExportacionError('No se seleccionó una carpeta para guardar el archivo.');
          return;
        }

        const uri = await FileSystem.StorageAccessFramework.createFileAsync(
          permiso.directoryUri,
          nombreArchivo,
          tipoArchivo
        );
        await FileSystem.writeAsStringAsync(uri, contenido, {
          encoding: FileSystem.EncodingType.Base64,
        });
        setExportacionMensaje('El archivo Excel se guardó en la carpeta seleccionada.');
        return;
      }

      const directorioCache = FileSystem.cacheDirectory;
      if (!directorioCache) {
        throw new Error('No está disponible la carpeta temporal para crear el archivo.');
      }
      const uri = `${directorioCache}${nombreArchivo}`;
      await FileSystem.writeAsStringAsync(uri, contenido, {
        encoding: FileSystem.EncodingType.Base64,
      });

      if (!(await Sharing.isAvailableAsync())) {
        throw new Error(
          'No hay una aplicación disponible para compartir o guardar el archivo.'
        );
      }
      await Sharing.shareAsync(uri, {
        mimeType: tipoArchivo,
        dialogTitle:
          destino === 'guardar'
            ? 'Guardar archivo de Excel'
            : 'Enviar listado de cantidades',
        UTI: 'org.openxmlformats.spreadsheetml.sheet',
      });
      setExportacionMensaje(
        destino === 'guardar'
          ? 'Se abrió el selector para guardar el archivo Excel.'
          : 'Se abrió el menú para compartir el archivo. Selecciona WhatsApp para enviarlo.'
      );
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      setExportacionError(`No se pudo generar o compartir el Excel. ${detalle}`);
    } finally {
      setExportando(false);
      setObjetodeobraExportar(null);
    }
  };

  const exportarObjetoDeObra = async (objetodeobra_id_param) => {
    setObjetoExportando(objetodeobra_id_param);
    setExportando(true);
    setExportacionMensaje('');
    setExportacionError('');

    const renglonesDelObjeto = renglonesAsignados.filter(
      (renglon) =>
        String(renglon.objetodeobra_id ?? 'default') ===
        String(objetodeobra_id_param ?? 'default')
    );

    if (renglonesDelObjeto.length === 0) {
      setExportacionError('No hay renglones asignados a este objeto de obra.');
      setExportando(false);
      setObjetoExportando(null);
      return;
    }

    try {
      const objeto = objetosdeobras?.find(
        (o) => String(o.id) === String(objetodeobra_id_param)
      );
      const nombreObjeto = objeto?.objetodeobra || 'Objeto de obra';
      const nombreLimpio = String(nombreObjeto)
        .replace(/[^a-zA-Z0-9]/g, '_')
        .slice(0, 25);
      const nombreSheet = `LC-${nombreLimpio}`.slice(0, 31);

      const datos = [
        [
          'No.',
          'Etapa',
          'Código',
          'Suministro',
          'Descripción',
          'Cantidad',
          'Unidad Medida',
          'Precio',
          'CM',
          'Importe Total',
        ],
        ...renglonesDelObjeto.map((renglon, index) => {
          const cantidadNum = Number(renglon.cantidad) || 0;
          const precio = Number(renglon.precio) || 0;
          return [
            index + 1,
            renglon.IDSubEtapa || '',
            renglon.IDRVariante || '',
            `${renglon.suministro_nombre || ''}${Number(renglon.suministro_precio_propio) === 1 ? ' (SUMINISTRO DE PRECIO PROPIO)' : ''}`,
            renglon.RVariante || '',
            cantidadNum,
            renglon.suministro_unidad || renglon.umedicion || '',
            precio,
            '1',
            cantidadNum * precio,
          ];
        }),
      ];
      const escaparXml = (valor) =>
        String(valor).replace(/[<>&'"]/g, (caracter) => ({
          '<': '&lt;',
          '>': '&gt;',
          '&': '&amp;',
          "'": '&apos;',
          '"': '&quot;',
        })[caracter]);
      const filasXml = datos
        .map((fila, indiceFila) => {
          const celdasXml = fila
            .map((valor, indiceColumna) => {
              const referencia = `${String.fromCharCode(65 + indiceColumna)}${
                indiceFila + 1
              }`;
              if (typeof valor === 'number' && Number.isFinite(valor)) {
                return `<c r="${referencia}"><v>${valor}</v></c>`;
              }
              return `<c r="${referencia}" t="inlineStr"><is><t xml:space="preserve">${escaparXml(
                valor ?? ''
              )}</t></is></c>`;
            })
            .join('');
          return `<row r="${indiceFila + 1}">${celdasXml}</row>`;
        })
        .join('');

      const zip = new PizZip();
      zip.file(
        '[Content_Types].xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
          '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
          '<Default Extension="xml" ContentType="application/xml"/>' +
          '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
          '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
          '</Types>'
      );
      zip.file(
        '_rels/.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
          '</Relationships>'
      );
      zip.file(
        'xl/workbook.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
          '<sheets><sheet name="' +
          nombreSheet +
          '" sheetId="1" r:id="rId1"/></sheets>' +
          '</workbook>'
      );
      zip.file(
        'xl/_rels/workbook.xml.rels',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
          '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
          '</Relationships>'
      );
      zip.file(
        'xl/worksheets/sheet1.xml',
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
          '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
          `<sheetData>${filasXml}</sheetData></worksheet>`
      );
      const contenido = zip.generate({ type: 'base64', compression: 'DEFLATE' });
      const fecha = new Date().toISOString().slice(0, 10);
      const nombreArchivo = `LC-${nombreLimpio}_${fecha}.xlsx`;
      const tipoArchivo =
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      const directorioCache = FileSystem.cacheDirectory;
      if (!directorioCache) {
        throw new Error('No está disponible la carpeta temporal para crear el archivo.');
      }
      const uri = `${directorioCache}${nombreArchivo}`;
      await FileSystem.writeAsStringAsync(uri, contenido, {
        encoding: FileSystem.EncodingType.Base64,
      });

      if (!(await Sharing.isAvailableAsync())) {
        throw new Error(
          'No hay una aplicación disponible para compartir o guardar el archivo.'
        );
      }
      await Sharing.shareAsync(uri, {
        mimeType: tipoArchivo,
        dialogTitle: `Exportar cantidades de ${nombreObjeto}`,
        UTI: 'org.openxmlformats.spreadsheetml.sheet',
      });
      setExportacionMensaje(
        `Se abrió el menú para compartir el Excel de ${nombreObjeto}.`
      );
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      setExportacionError(`No se pudo generar el Excel. ${detalle}`);
    } finally {
      setExportando(false);
      setObjetoExportando(null);
    }
  };

  const cargarObjetosParaImportar = async () => {
    try {
      const [objs, objetoActivo] = await Promise.all([
        obtenerObjetosdeobras(db),
        obtenerObjetodeobraActivo(db),
      ]);
      if (!objs?.length) {
        setObjetosdeobras([]);
        setObjetoImportando(null);
        Alert.alert('Validación', 'No hay objetos de obra disponibles para importar el listado.');
        return false;
      }

      setObjetosdeobras(objs);
      const objetoPredeterminado =
        objs.find(
          (objeto) =>
            String(objeto.id) === String(objetoActivo?.objetodeobra_activo)
        ) ??
        objs.find((objeto) => String(objeto.id) === String(objetodeobra_id)) ??
        objs[0];
      setObjetoImportando(String(objetoPredeterminado.id));
      return true;
    } catch (e) {
      const detalle = e instanceof Error ? e.message : String(e);
      Alert.alert('Error', `No se pudieron cargar los objetos de obra. ${detalle}`);
      return false;
    }
  };


  const importarCantidadesObjeto = async (objetodeobra_id_param) => {  
  try {
    const res = await DocumentPicker.getDocumentAsync({
      type: [
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'application/zip',
        '*/*',
      ],
      copyToCacheDirectory: true,
    });

    if (res.canceled || !res.assets || res.assets.length === 0) {
      setObjetoImportando(null);
      return;
    }

    setImportando(true);
    const uri = res.assets[0].uri;
    let contenidoBase64;

    try {
      contenidoBase64 = await FileSystem.readAsStringAsync(uri, {
        encoding: 'base64',
      });
    } catch (readError) {
      console.error('Error detallado:', readError);
      throw new Error('No se pudo leer el archivo Excel seleccionado.');
    }

    await new Promise((resolve) => setTimeout(resolve, 0));
    const zip = new PizZip(contenidoBase64, { base64: true });

    // ─────────────────────────────────────────────────────────────
    // ✅ 1) CARGAR TABLA DE STRINGS COMPARTIDOS (sharedStrings.xml)
    //    Excel de Microsoft guarda los textos aquí y las celdas
    //    solo contienen un índice (<c t="s"><v>15</v></c>).
    // ─────────────────────────────────────────────────────────────
    const sharedStringsXml = zip.file('xl/sharedStrings.xml')?.asText() || '';
    const sharedStrings = [];
    const sharedStringRegex = /<si\b[\s\S]*?<\/si>/g;
    let sharedStringMatch;
    while ((sharedStringMatch = sharedStringRegex.exec(sharedStringsXml)) !== null) {
      const textRegex = /<t[^>]*>([\s\S]*?)<\/t>/g;
      let textMatch;
      let texto = '';
      while ((textMatch = textRegex.exec(sharedStringMatch[0])) !== null) {
        texto += textMatch[1];
      }
      sharedStrings.push(texto);
    }

    // Helper para decodificar entidades XML básicas
    const decodeXml = (s) =>
      String(s)
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&apos;/g, "'")
        .replace(/&amp;/g, '&');

    // ✅ Convierte "E2" -> 4 (índice 0-based de columna)
    const colLetterToIndex = (ref) => {
      const letters = (ref.match(/^[A-Z]+/) || [''])[0];
      let n = 0;
      for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
      return n - 1;
    };

    // ─────────────────────────────────────────────────────────────
    // (Opcional) Leer workbook.xml por si en el futuro necesitas
    // mapear nombres de hoja a archivos. No es necesario aquí.
    // ─────────────────────────────────────────────────────────────

    const objetodeobraIdFinal = objetodeobra_id_param;

    const sheetXml = zip.file('xl/worksheets/sheet1.xml')?.asText() || '';

    const datosRenglones = [];
    let enCabecera = false;
    const filaRegex = /<row[^>]*>[\s\S]*?<\/row>/g;
    let filaMatch;
    let filaIndex = 0;

    while ((filaMatch = filaRegex.exec(sheetXml)) !== null) {
      if (filaIndex > 0 && filaIndex % 200 === 0) {
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
      filaIndex += 1;
      const filaXml = filaMatch[0];
      const celdas = filaXml.match(/<c[^>]*>[\s\S]*?<\/c>/g) || [];
      const valoresFila = [];

      for (const celdaXml of celdas) {
        // ✅ Posicionar por referencia de columna (r="E2")
        const refMatch = celdaXml.match(/r="([A-Z]+\d+)"/);
        const colIdx = refMatch ? colLetterToIndex(refMatch[1]) : valoresFila.length;

        let valor = '';

        // ¿Es shared string? (t="s")
        const esShared = /t="s"/.test(celdaXml);
        const inlineMatch = celdaXml.match(/<is>[\s\S]*?<t[^>]*>([\s\S]*?)<\/t>[\s\S]*?<\/is>/);
        const vMatch = celdaXml.match(/<v>([\s\S]*?)<\/v>/);

        if (inlineMatch) {
          valor = decodeXml(inlineMatch[1]);
        } else if (esShared && vMatch) {
          const idx = parseInt(vMatch[1], 10);
          valor = decodeXml(sharedStrings[idx] ?? '');
        } else if (vMatch) {
          // numérico o booleano
          valor = vMatch[1];
        }

        valoresFila[colIdx] = valor;
      }

      // Rellenar huecos de columnas omitidas por Excel
      const TOTAL_COLS = 10;
      for (let i = 0; i < TOTAL_COLS; i++) {
        if (valoresFila[i] === undefined) valoresFila[i] = '';
      }

      const filaTexto = valoresFila.join(' | ');

      if (filaTexto.includes('Descripción') || filaTexto.includes('Código')) {
        enCabecera = true;
        continue;
      }

      if (!enCabecera) continue;
      if (valoresFila.every((v) => String(v).trim() === '')) continue;

      const codigoRC = (valoresFila[2] || '').trim();      // C - Código
      const IDRecurso = (valoresFila[3] || '').trim();     // D - Suministro
      const descripcion = (valoresFila[4] || '').trim();   // E - Descripción
      const cantidadRaw = (valoresFila[5] || '').trim();   // F - Cantidad
      const umRaw = (valoresFila[6] || '').trim();         // G - Unidad Medida

      if (!codigoRC && !descripcion) continue;

      const cantidadNum = Number(cantidadRaw) || 0;

      let codigoFinal = String(codigoRC);
      // Normaliza código: si viene sin ceros a la izquierda y tiene 5 dígitos, lo dejamos
      // con cero inicial (comportamiento original). Si quieres forzar 6 dígitos, usa:
      //   codigoFinal = codigoFinal.padStart(6, '0');
      if (codigoFinal.length === 5 && !codigoFinal.startsWith('0')) {
        codigoFinal = '0' + codigoFinal;
      }

      datosRenglones.push({
        IDRVariante: codigoFinal,
        descripcion: descripcion,
        cantidad: cantidadNum,
        IDRecurso: IDRecurso,
        IDSubEtapa: (valoresFila[1] || '').trim(), // B - Etapa
        um: umRaw,
        cm: (valoresFila[8] || '').trim(),         // I - CM
      });
    }

    if (datosRenglones.length === 0) {
      throw new Error('No se encontraron renglones válidos en el archivo Excel.');
    }

    const obraIdFinal = idObra;
    const hoy = new Date();
    const fecha = `${String(hoy.getDate()).padStart(2, '0')}/${String(
      hoy.getMonth() + 1
    ).padStart(2, '0')}/${hoy.getFullYear()}`;

    const montoTotalImportado = await agregarRenglonesCalObraEnLote(
      db,
      obraIdFinal,
      objetodeobraIdFinal,
      datosRenglones,
      `Renglón Importado el ${fecha}`
    );

    if (obraIdFinal) {
      setRenglonesAsignados(await obtenerRenglonesAsignados(db, obraIdFinal));
      await actualizarPrecioObra(db, obraIdFinal);
      await actualizarImportesPartidasDesdeListado(db, obraIdFinal);
    }

    // ✅ MOSTRAMOS LA VENTANA EMERGENTE CON EL RESUMEN
    const mensajeResumen = `Se importaron correctamente ${
      datosRenglones.length
    } renglón(es) al Objeto de Obra seleccionado.\n\nMonto Total Importado: $${montoTotalImportado.toFixed(
      2
    )}`;

    Alert.alert('Importación Exitosa', mensajeResumen, [{ text: 'OK' }]);
  } catch (error) {
    const detalle = error instanceof Error ? error.message : String(error);
    Alert.alert('Error de Importación', detalle);
  } finally {
    setImportando(false);
    setObjetoImportando(null);
  }
};



  const preguntarDestinoExportacion = () => {
    setExportacionMensaje('');
    setExportacionError('');
    setExportacionVisible(true);
  };

  // ✅ FIX 10: guard por si el input aún no está montado
  useEffect(() => {
    if (modalVisible && filtroRef.current) {
      filtroRef.current.focus();
    }
  }, [modalVisible]);

  // ✅ FIX 1: TODO el JSX queda dentro del contentContainer,
  // todos los modales dentro del mismo return.
  return (
    <View style={styles.contentContainer}>
      <ScreenHeader
        title={'LISTADO DE CANTIDADES'}
        count={renglonesAsignados.length}
        onBack={() => router.back()}
      />
      <View style={{flexDirection: 'row', justifyContent: 'space-around', marginRight: 35}}>
        <Text style={styles.headerFiltro}>
          {laObra.obra ? laObra.obra.toUpperCase() : ''}
        </Text>
        
        <Link href="/Obras" asChild>
          <Pressable style={{alignItems: 'center'}}>
          <FontAwesome5 name="building" size={30} color="#192f6a" />          
          </Pressable>
        </Link>
        
      </View>
      

      <View style={styles.assignedListTitle}>
          <Text>
            Costo </Text>
            <Text style={{fontWeight: 'bold'}}>
            $
            {(
              Number(costoTotalObra)
            ).toFixed(2)}
            </Text>
          
        </View>

      {objetosDeObra.length > 0 && (
        <View style={styles.objetosResumen}>
          <Text style={styles.objetosResumenTitle}>OBJETOS DE ESTA OBRA</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.objetosResumenLista}
          >
            {objetosDeObra.map((objeto) => {
              const precio = Number(
                totalesPorObjeto.get(String(objeto.objetodeobra_id)) ?? 0
              );
              const cantidadObjetoActual = Number(objeto.cantidad ?? 1);
              return (
                <View
                  key={String(objeto.objetodeobra_id)}
                  style={styles.objetoResumenCard}
                >
                  <Text style={styles.objetoResumenNombre} numberOfLines={2}>
                    {objeto.objetodeobra}
                  </Text>
                  <Text style={styles.objetoResumenDetalle}>
                    Cantidad: {cantidadObjetoActual} {objeto.unidadmedida || objeto.um}
                  </Text>
                  <Text style={styles.objetoResumenDetalle}>
                    Precio unitario: ${precio.toFixed(2)}
                  </Text>
                  <Text style={styles.objetoResumenImporte}>
                    Importe: ${(cantidadObjetoActual * precio).toFixed(2)}
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Definir cantidad y unidad de ${objeto.objetodeobra}`}
                    onPress={() => abrirDatosObjetoDeObra(objeto)}
                    style={styles.objetoResumenEditar}
                  >
                    <FontAwesome5 name="edit" size={13} color="#ffffff" />
                    <Text style={styles.objetoResumenEditarTexto}>Cantidad y unidad</Text>
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
        </View>
      )}

      <View style={styles.listModeContainer}>
        <View>
          <Pressable
          accessibilityLabel="Alternar modo reducido"
          onPress={toggleModoReducido}
          style={styles.botonModoReducido}
        >
          <Text style={styles.botonModoReducidoTexto}>
            {modoReducido ? 'Modo Completo' : 'Modo Reducido'}
          </Text>
        </Pressable>
        </View>
        <View style={{flexDirection: 'row', alignItems: 'center'}}>
          <Link href="/Renglones" asChild>
            <Pressable style={{ alignItems: 'center', marginRight: 10 }}
            onPress={() => { 
              activarObra(idObra);
            }}
            >
              <FontAwesome5 name="plus" size={20} color="#192f6a" />
            </Pressable>
          </Link>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Importar cantidades de objeto de obra`}
            onPress={async () => {
              if (await cargarObjetosParaImportar()) {
                setModalSeleccionarObjetoImportarVisible(true);
              }
            }}
            style={[styles.importObjetoButton,
                      isPremiumDisabled()  && { opacity: 0.3 }]
                    }
            disabled={isPremiumDisabled()}
          >
            <FontAwesome5
              name="file-import"
              size={14}
              color="#ffffff"
            />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Generar Excel del listado de cantidades"
            onPress={preguntarDestinoExportacion}
            style={styles.exportButton}
          >
            <FontAwesome5 name="file-excel" size={16} color="#ffffff" />
          </Pressable>
        </View>
      </View>

      <FlatList
        style={{ paddingHorizontal: 5 }}
        data={renglonesVisibles}
        keyExtractor={(item) => String(item.asignacion_id)}
        renderItem={({ item, index }) => (
          <View>
            {(index === 0 ||
              String(renglonesVisibles[index - 1].objetodeobra_id ?? 'default') !==
                String(item.objetodeobra_id ?? 'default')) && (
              <Swipeable
                renderRightActions={() => (
                  <>
                  <RectButton
                    accessibilityRole="button"
                    accessibilityLabel={`Eliminar ${
                      item.objetodeobra || 'objeto de obra'
                    } de la obra`}
                    onPress={() => confirmarEliminarObjetoDeObra(item)}
                    style={styles.swipeDeleteAction}
                  >
                    <FontAwesome5 name="trash" size={18} color="#fff" />
                  </RectButton>

                  <RectButton
                    accessibilityRole="button"
                    accessibilityLabel={`Eliminar ${
                      item.objetodeobra || 'objeto de obra'
                    } de la obra`}
                    onPress={() => cambiarObjetoDeObra(item)}
                    style={styles.swipeChangeOOAction}
                  >
                  <FontAwesome5
                  name='exchange-alt'
                  size={16}
                  color="#fff"
                />
                 </RectButton>
                 <RectButton
                    accessibilityRole="button"
                    accessibilityLabel={`Exportar cantidades de ${
                      item.objetodeobra || 'objeto de obra'
                    }`}
                    onPress={() => {setObjetodeobraExportar(item.objetodeobra_id); preguntarDestinoExportacion();/* exportarObjetoDeObra(item.objetodeobra_id)*/}}
                    style={styles.swipeChangeOOAction}
                    disabled={
                      objetoExportando === item.objetodeobra_id || exportando
                    }
                  >
                    <FontAwesome5 name="file-excel" size={14} color="#ffffff" />
                  </RectButton>
                  
                 </>
                )}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${objetosColapsados.has(String(item.objetodeobra_id ?? 'default')) ? 'Expandir' : 'Contraer'} listado de ${item.objetodeobra || 'Por defecto'}`}
                  onPress={() => alternarObjetoColapsado(item.objetodeobra_id)}
                  style={styles.objetoObraHeader}
                >
                  <Text style={styles.objetoObraHeading}>
                    {item.objetodeobra || 'Por defecto'}
                  </Text>
                  <Text style={styles.assignedPrice}>
                    $
                    {(
                      totalesPorObjeto.get(
                        String(item.objetodeobra_id ?? 'default')
                      ) ?? 0
                    ).toFixed(2)}
                  </Text>
                  <FontAwesome5
                    name={objetosColapsados.has(String(item.objetodeobra_id ?? 'default')) ? 'chevron-down' : 'chevron-up'}
                    size={14}
                    color="#192f6a"
                  />
                </Pressable>
              </Swipeable>
            )}
            {!objetosColapsados.has(String(item.objetodeobra_id ?? 'default')) && (
            <Swipeable
              ref={(ref) => {
                const key = String(item.asignacion_id);
                if (ref) swipeableRefs.current.set(key, ref);
                else swipeableRefs.current.delete(key);
              }}
              renderRightActions={() => (
                <>
                
                <RectButton
                  accessibilityRole="button"
                  accessibilityLabel={`Eliminar renglón ${item.IDRVariante} de la obra`}
                  onPress={() => confirmarEliminarRenglon(item)}
                  style={styles.swipeDeleteAction}
                >
                  <FontAwesome5 name="trash" size={18} color="#fff" />
                </RectButton>
                
                
                <View style={{ flexDirection: 'column', justifyContent: 'space-between'}}>  
                  <View>                
                    <RectButton
                      accessibilityRole="button"
                      accessibilityLabel={`Subir nivel del renglón ${item.IDRVariante}`}
                      onPress={() => subirNivelRenglon(item)}
                      style={styles.swipeMoveActionUp}
                    >
                      <FontAwesome5 name="angle-up" size={18} color="#fff" />
                    </RectButton>
                    <Text style={{textAlign: 'center', color: '#4b86b4', fontWeight: 'bold'}}>{item.orden}</Text>
                    <RectButton
                      accessibilityRole="button"
                      accessibilityLabel={`Bajar nivel del renglón ${item.IDRVariante}`}
                      onPress={() => bajarNivelRenglon(item)}
                      style={styles.swipeMoveActionDown}
                    >
                      <FontAwesome5 name="angle-down" size={18} color="#fff" />
                    </RectButton>
                  </View>
                  <RectButton
                    accessibilityRole="button"
                    accessibilityLabel={`Desglozar el renglón ${item.IDRVariante}`}
                    onPress={() => desglozarRenglon(item)}
                    style={styles.swipeDesglozarAction}
                  >
                    <FontAwesome5 name="unlink" size={14} color="#fff" />
                  </RectButton>
          
                </View>
                </>
              )}
            >
              <Pressable onPress={async () => {await activarObra(idObra);
                                          router.push({ pathname: '/AgregarRenglonObra', 
                                                      params: { id: String(item.asignacion_id),
                                                      idrVariante: String(item.IDRVariante),
                                                      conMateriales: String(item.cm) === "1" ? true : false,
                                                      actualizar: true,
                                                      listadodecantidadesID: item.asignacion_id } }
                                                      )}
            }
              >
                <View style={[
                  commonStyles.detallesItemContainer,
                  styles.assignedCard,
                  item.desglozado === 1
                    ? { backgroundColor: '#fff3cd', borderLeftWidth: 4, borderLeftColor: '#ffc107' }
                    : item.desglozado_padre_id
                    ? { backgroundColor: '#e8f5e9', borderLeftWidth: 4, borderLeftColor: '#4caf50' }
                    : { borderLeftWidth: 4, borderLeftColor: '#535353'}
                ]}>
                  {modoReducido ? (
                    <>
                      <View style={{ flex: 1, flexDirection: 'row' }}>
                        <Text style={styles.subetapa}>
                          Etapa: <Text style={{fontWeight: 'bold'}}> {item.IDSubEtapa || ''} </Text>{item.SubEtapa || ''}
                        </Text>
                      </View>
                      <View style={styles.assignedLineHeader}>
                        <Text
                          style={[styles.assignedHierarchy, { fontSize: 10, lineHeight: 11 }]}
                          numberOfLines={1}
                          ellipsizeMode="tail"
                        >
                          {[item.SobreGrupo, item.Grupo, item.SubGrupo]
                            .filter(Boolean)
                            .join(' | ') || 'Sin jerarquía'}
                        </Text>
                      </View>
                      <Text
                        style={styles.assignedDescription}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                      >
                       <Text style={{fontWeight: 'bold'}} >
                          {item.IDRVariante}
                        </Text> {item.RVariante || 'Renglón sin descripción'}
                      </Text>
                      {!!item.suministro_nombre && (
                        <Text style={{flexDirection: 'row'}} numberOfLines={1} ellipsizeMode="tail">
                        <Text style={{marginTop: 0, fontSize: 14, fontWeight: 'bold'}} >
                          {`${item.IDRecurso}`}
                        </Text>
                         <Text style={[styles.suministroAsignado]} >
                          {` ${item.suministro_nombre} `}
                        </Text>
                        </Text>
                      )}
                      {Number(item.suministro_precio_propio) === 1 && (
                         <Text style={{ color: '#192f6a', fontSize: 10, fontWeight: '700' }}>
                           SUMINISTRO DE PRECIO PROPIO
                         </Text>
                      )}
                      <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between', marginTop: 0 }}>
                        <Text style={[styles.assignedPrice, { marginTop: 0 }]}>
                          {Number(item.cantidad).toFixed(4)} x {item.um || ''}
                        </Text>
                        <View style={{ flexDirection: 'row' }}>
                          <Text style={[styles.assignedPrice, { marginTop: 0 }]}>
                            Precio: ${item.IDRecurso ? Number(item.precioRecurso ?? 0).toFixed(2) : Number(item.precio ?? 0).toFixed(2)}
                          </Text>
                          <Text style={[styles.assignedPrice, { marginLeft: 10, marginTop: 0 }]}>
                            Costo: ${( (item.IDRecurso ? Number(item.precioRecurso ?? 0) : Number(item.precio ?? 0)) * Number(item.cantidad ?? 0)).toFixed(2)}
                          </Text>
                        </View>
                      </View>
                      {item.conMateriales ? (
                      <View
                        style={[
                          styles.conMaterialesBadge,
                          styles.conMaterialesBadgeReducido,
                        ]}
                      >
                        <Text
                          style={[
                            styles.conMaterialesBadgeText,
                            styles.conMaterialesBadgeTextReducido,
                          ]}
                        >
                          cM
                        </Text>
                      </View>
                      )
                    :
                    null}
                    </>
                  ) : (
                    <>
                      <View style={{ flex: 1, flexDirection: 'row' }}>
                        <Text style={styles.subetapa}>
                          Etapa: <Text style={{fontWeight: 'bold'}}> {item.IDSubEtapa || ''} </Text>{item.SubEtapa || ''}
                        </Text>
                      </View>

                      <View style={styles.assignedLineHeader}>
                        
                        <Text
                          style={styles.assignedHierarchy}
                          numberOfLines={2}
                          ellipsizeMode="tail"
                        >
                          {[item.SobreGrupo, item.Grupo, item.SubGrupo]
                            .filter(Boolean)
                            .join(' | ') || 'Sin jerarquía'}
                        </Text>
                      </View>
                      <Text style={styles.assignedDescription}>
                       <Text style={{fontWeight: 'bold'}}>
                          {item.IDRVariante}
                        </Text> {item.RVariante || 'Renglón sin descripción'}
                      </Text>
                      {!!item.cm && (
                        <Text style={styles.assignedNotes}>
                          Incluyecdo los Materiales
                        </Text>
                      )}
                      {!!item.suministro_nombre && (
                        <Text style={{flexDirection: 'row'}}>
                        <Text style={{marginTop: 0, fontSize: 14, fontWeight: 'bold'}} >
                          {`${item.IDRecurso}`}
                        </Text>
                         <Text style={[styles.suministroAsignado, ]} >
                          {` ${item.suministro_nombre} `}
                        </Text>
                        </Text>
                      )}
                      {Number(item.suministro_precio_propio) === 1 && (
                         <Text style={{ color: '#192f6a', fontSize: 10, fontWeight: '700' }}>
                           SUMINISTRO DE PRECIO PROPIO
                         </Text>
                      )}
                      <View style={{ flex: 1, flexDirection: 'row',   justifyContent: 'space-between'}}>
                        <Text style={styles.assignedPrice}>
                          {Number(item.cantidad).toFixed(4)} x {item.um || ''}
                        </Text>
                        <View style={{ flexDirection: 'row'}}>
                          <Text style={styles.assignedPrice}>
                            Precio: ${item.IDRecurso ? Number(item.precioRecurso ?? 0).toFixed(2) : Number(item.precio ?? 0).toFixed(2)}
                          </Text>
                          <Text style={[styles.assignedPrice, {marginLeft: 10}]}>
                            <Text>
                            Costo: </Text>
                            <Text >
                            $
                            {(
                              (item.IDRecurso ? Number(item.precioRecurso ?? 0) : Number(item.precio ?? 0)) * Number(item.cantidad ?? 0)
                            ).toFixed(2)}
                            </Text>
                          </Text>
                        </View>
                      </View>
                      {!!item.observaciones && (
                        <Text style={styles.assignedNotes}>
                          {item.observaciones}
                        </Text>
                      )}

                      {item.conMateriales ? (
                      <View
                        style={[
                          styles.conMaterialesBadge,
                          styles.conMaterialesBadgeReducido,
                        ]}
                      >
                        <Text
                          style={[
                            styles.conMaterialesBadgeText,
                            styles.conMaterialesBadgeTextReducido,
                          ]}
                        >
                          cM
                        </Text>
                      </View>
                      )
                    :
                    null}
                    </>
                  )}
                </View>
              </Pressable>
            </Swipeable>
            )}
          </View>
        )}
        ListEmptyComponent={
          <View>
            <Text style={styles.emptyAssignedList}>
              Esta obra aún no tiene renglones asignados.
            </Text>

            <Link href="/Renglones" asChild>
              <Pressable style={{ alignItems: 'center' }}
                onPress={() => { 
                  activarObra(idObra);
                }}
              >
                <FontAwesome5 name="bars" size={30} color="#192f6a" />
                <Text
                  style={styles.cabecera}
                  adjustsFontSizeToFit
                  numberOfLines={1}
                  minimumFontScale={0.6}
                >
                  Ir a Renglones
                </Text>
              </Pressable>
            </Link>
          </View>
        }
        onEndReached={undefined}
        onEndReachedThreshold={undefined}
        initialNumToRender={10}
        maxToRenderPerBatch={10}
        windowSize={5}
        removeClippedSubviews
      />

      {/* ===== MODAL FILTRO ===== */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={handleCancelar}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <Text style={styles.modalTitle}>Filtrado</Text>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingBottom: 16 }}
            >
              <Text style={styles.label}>Filtro</Text>
              <TextInput
                ref={filtroRef}
                style={commonStyles.input}
                placeholder="Filtro..."
                value={filtro}
                onChangeText={setFiltro}
              />
            </ScrollView>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginTop: 12,
              }}
            >
              <TouchableOpacity
                style={commonStyles.buttonAgregar}
                onPress={handleFiltrar}
              >
                <Text style={commonStyles.buttonTextAgregar}>Filtrar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={commonStyles.buttonCancelar}
                onPress={handleCancelar}
              >
                <Text style={commonStyles.buttonTextAgregar}>Cancelar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ===== MODAL SELECCIONAR OBJETO PARA IMPORTAR ===== */}
      <Modal
        visible={modalSeleccionarObjetoImportarVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setObjetoImportando(null);
          setModalSeleccionarObjetoImportarVisible(false);
        }}
      >
        <View style={styles.importModalOverlay}>
          <View style={styles.importModalContainer}>
            <Text style={styles.importModalTitle}>
              Importar Listado a Objeto de Obra
            </Text>
            <Text style={styles.importModalMessage}>
              Selecciona el Objeto de Obra al que se importará el listado.
            </Text>
            <View style={styles.pickerWrapper}>
              <NativePicker
                selectedValue={objetoImportando ?? ''}
                onValueChange={(value) => setObjetoImportando(value)}
              >
                {(objetosdeobras ?? []).map((oo) => (
                  <NativePicker.Item key={oo.id} label={oo.objetodeobra} value={String(oo.id)} />
                ))}
              </NativePicker>
            </View>
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginTop: 16,
              }}
            >
              <TouchableOpacity
                style={commonStyles.buttonCancelar}
                onPress={() => {
                  setObjetoImportando(null);
                  setModalSeleccionarObjetoImportarVisible(false);
                }}
              >
                <Text style={commonStyles.buttonTextAgregar}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={commonStyles.buttonAgregar}
                onPress={() => {
                  if (objetoImportando == null) {
                    Alert.alert('Validación', 'Seleccione un objeto de obra para importar el listado.');
                    return;
                  }
                  importarCantidadesObjeto(objetoImportando);
                  setModalSeleccionarObjetoImportarVisible(false);
                  //setImportModalVisible(true);
                }}
              >
                <Text style={commonStyles.buttonTextAgregar}>
                  Seleccionar
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={cargandoPreliminares}
        transparent
        animationType="fade"
        onRequestClose={() =>
          Alert.alert('Carga en curso', 'Espera a que termine la carga de preliminares.')
        }
      >
        <View style={styles.importProgressOverlay}>
          <View style={styles.importProgressContainer}>
            <ActivityIndicator size="large" color="#4b86b4" />
            <Text style={styles.importProgressTitle}>
              Cargando preliminares
            </Text>
            <Text style={styles.importProgressHint}>
              Puede tardar un momento si el listado es grande.
            </Text>
          </View>
        </View>
      </Modal>

      <Modal
        visible={importando}
        transparent
        animationType="fade"
        onRequestClose={() =>
          Alert.alert('Importación en curso', 'Espera a que termine el proceso.')
        }
      >
        <View style={styles.importProgressOverlay}>
          <View style={styles.importProgressContainer}>
            <ActivityIndicator size="large" color="#4b86b4" />
            <Text style={styles.importProgressTitle}>
              Importando Listado de cantidades
            </Text>
          </View>
        </View>
      </Modal>

     
      {/* ===== MODAL DETALLE DEL RENGLÓN ===== */}
      <Modal
        visible={modalDetalleVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={handleCancelar}
      >
        <View style={styles.modalOverlay2}>
          <View style={styles.modalContainer2}>
            <View style={commonStyles.gradienteContainer}>
              <TouchableOpacity onPress={handleCancelar}>
                <FontAwesome5
                  style={{ marginRight: 10 }}
                  name="arrow-left"
                  size={20}
                  color="#192f6a"
                />
              </TouchableOpacity>

              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Image
                  source={require('../assets/logo.png')}
                  style={styles.logo}
                  resizeMode="contain"
                />
                <View
                  style={{ flexDirection: 'column', alignItems: 'flex-start' }}
                >
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                    }}
                  >
                    <Text style={styles.headerText}>ENCODIGO</Text>
                    <Text style={styles.headerText2}>PRECONS III</Text>
                  </View>
                  <Text style={styles.headerText}>
                    DETALLES DEL RENGLÓN CONSTRUCTIVO
                  </Text>
                </View>
              </View>
              <Text></Text>
            </View>

            {elementoSeleccionado ? (
              <View style={styles.detallesItemContainer}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 0,
                  }}
                >
                  <Text style={commonStyles.campoCodigo}>
                    {elementoSeleccionado.IDRVariante}{' '}
                  </Text>
                  <Text
                    style={[commonStyles.campoCodigo2, { flex: 1, flexShrink: 1 }]}
                    numberOfLines={3}
                    ellipsizeMode="tail"
                  >
                    {elementoSeleccionado.SobreGrupo} |{' '}
                    {elementoSeleccionado.Grupo} |{' '}
                    {elementoSeleccionado.SubGrupo}
                  </Text>
                </View>

                <Text
                  style={{
                    fontSize: 14,
                    fontFamily: 'FiraSans_400Regular',
                    fontWeight: 'bold',
                  }}
                  numberOfLines={2}
                >
                  {elementoSeleccionado.RVariante}
                </Text>
                <Text
                  style={{
                    fontSize: 16,
                    fontFamily: 'FiraSans_400Regular',
                    fontWeight: 'bold',
                    textAlign: 'center',
                  }}
                >
                  Precio: ${Number(elementoSeleccionado.Precio ?? 0).toFixed(2)} x{' '}
                  {elementoSeleccionado.umedicion} (Perfil salarial: {elementoSeleccionado.perfilsalarial_id ?? 'N/A'})
                </Text>

                <View style={styles.resumenContainer2}>
                  <View
                    style={{
                      display: 'flex',
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                    }}
                  >
                    <View style={styles.gradienteResumenContainerFichas}>
                      <Text
                        style={{ textAlign: 'center', marginTop: 2 }}
                        adjustsFontSizeToFit
                        numberOfLines={1}
                        minimumFontScale={0.6}
                      >
                        Costo de Materiales
                      </Text>
                      <Text
                        style={styles.resumenNumero}
                        adjustsFontSizeToFit
                        numberOfLines={1}
                      >
                        $
                        {Number(
                          elementoSeleccionado.CDMateriales ?? 0
                        ).toFixed(2)}
                      </Text>
                    </View>
                    <View style={styles.gradienteResumenContainerFichas}>
                      <Text
                        style={{ textAlign: 'center', marginTop: 2 }}
                        adjustsFontSizeToFit
                        numberOfLines={1}
                        minimumFontScale={0.6}
                      >
                        Costo Mano de Obra
                      </Text>
                      <Text
                        style={styles.resumenNumero}
                        adjustsFontSizeToFit
                        numberOfLines={1}
                      >
                        ${Number(elementoSeleccionado.CDManoObra ?? 0).toFixed(2)} (Perfil: {elementoSeleccionado.perfilsalarial_id ?? 'N/A'})
                      </Text>
                    </View>
                  </View>

                  <View
                    style={{
                      display: 'flex',
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                    }}
                  >
                    <View style={styles.gradienteResumenContainerFichas}>
                      <Text
                        style={{ textAlign: 'center', marginTop: 2 }}
                        adjustsFontSizeToFit
                        numberOfLines={1}
                        minimumFontScale={0.6}
                      >
                        Costo Uso de Equipos
                      </Text>
                      <Text
                        style={styles.resumenNumero}
                        adjustsFontSizeToFit
                        numberOfLines={1}
                      >
                        $
                        {Number(
                          elementoSeleccionado.CDUsoEquipos ?? 0
                        ).toFixed(2)}
                      </Text>
                    </View>
                    <View style={styles.gradienteResumenContainerFichas}>
                      <Text
                        style={{ textAlign: 'center', marginTop: 2 }}
                        adjustsFontSizeToFit
                        numberOfLines={1}
                        minimumFontScale={0.6}
                      >
                        Horas Hombre
                      </Text>
                      <Text
                        style={styles.resumenNumero}
                        adjustsFontSizeToFit
                        numberOfLines={1}
                      >
                        ${elementoSeleccionado.HorasHombre}
                      </Text>
                    </View>
                  </View>

                  <View
                    style={{
                      display: 'flex',
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                    }}
                  >
                    <View style={styles.gradienteResumenContainerFichas}>
                      <Text
                        style={{ textAlign: 'center', marginTop: 2 }}
                        adjustsFontSizeToFit
                        numberOfLines={1}
                        minimumFontScale={0.6}
                      >
                        Horas Equipo
                      </Text>
                      <Text
                        style={styles.resumenNumero}
                        adjustsFontSizeToFit
                        numberOfLines={1}
                      >
                        ${elementoSeleccionado.HorasEquipos}
                      </Text>
                    </View>
                    <View style={styles.gradienteResumenContainerFichas}>
                      <Text
                        style={{ textAlign: 'center', marginTop: 2 }}
                        adjustsFontSizeToFit
                        numberOfLines={1}
                        minimumFontScale={0.6}
                      >
                        Horas Total
                      </Text>
                      <Text
                        style={styles.resumenNumero}
                        adjustsFontSizeToFit
                        numberOfLines={1}
                      >
                        ${elementoSeleccionado.HorasTotal}
                      </Text>
                    </View>
                  </View>
                </View>
              </View>
            ) : null}

            {/* ✅ FIX 2 + 3: solo FlatList con ListHeaderComponent (sin ScrollView anidado) */}
            {detallesRenglon ? (
              <FlatList
                style={{ flex: 1 }}
                data={detallesRenglon}
                keyExtractor={(item, index) =>
                  `${item.IDRecurso}-${index}`
                }
                ListHeaderComponent={
                  <Text
                    style={{
                      fontSize: 12,
                      fontFamily: 'FiraSans_400Regular',
                      textAlign: 'left',
                      paddingHorizontal: 20,
                    }}
                  >
                    ELEMENTOS DE COMPOSICIÓN {detallesRenglon.length}
                  </Text>
                }
                renderItem={({ item }) => (
                  <View
                    style={[
                      commonStyles.detallesItemContainer,
                      { paddingVertical: 0 },
                    ]}
                  >
                    <View
                      style={{ flexDirection: 'row', alignItems: 'flex-start' }}
                    >
                      <Text style={commonStyles.campoCodigo2}>
                        {item.IDRecurso}{' '}
                      </Text>
                      <Text
                        style={{
                          fontSize: 12,
                          fontFamily: 'FiraSans_400Regular',
                          fontWeight: 'bold',
                        }}
                      >
                        {' '}
                        {Number(item.PrecioPropio) === 1
                          ? 'SUMINISTRO DE PRECIO PROPIO'
                          : item.tiporecurso}{' '}
                      </Text>
                    </View>
                    <Text
                      style={{ fontSize: 14, fontFamily: 'FiraSans_400Regular' }}
                    >
                      {item.Recurso}
                    </Text>

                    {/* ✅ FIX 2: se eliminó el <View> anidado dentro de <Text> */}
                    <Text
                      style={[
                        commonStyles.campoCodigo2,
                        { flex: 1, flexShrink: 1 },
                      ]}
                      numberOfLines={3}
                      ellipsizeMode="tail"
                    >
                      {item.Peso ? `Precio: $${item.Precio} | ` : ''}
                      Norma: {item.Norma} x {item.umedicion}
                      {item.Peso ? ` | Peso: ${item.Peso}kg` : ''}
                    </Text>
                  </View>
                )}
                windowSize={5}
                removeClippedSubviews
              />
            ) : null}

            <Pressable
              style={commonStyles.buttonFlotante}
              onPress={() => agregarAObra()}
            >
              <FontAwesome5 name="plus" size={18} color="white" />
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* ===== MODAL AGREGAR A OBRA ===== */}
      <Modal
        visible={modalagregarAObraVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={handleCancelarAgregandoAObra}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <View style={commonStyles.gradienteContainer}>
              <TouchableOpacity onPress={handleCancelarAgregandoAObra}>
                <FontAwesome5
                  style={{ marginRight: 10 }}
                  name="arrow-left"
                  size={20}
                  color="#192f6a"
                />
              </TouchableOpacity>

              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Image
                  source={require('../assets/logo.png')}
                  style={styles.logo}
                  resizeMode="contain"
                />
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <Text
                    style={[styles.headerText, { flex: 1, flexShrink: 1 }]}
                    numberOfLines={3}
                    ellipsizeMode="tail"
                  >
                    AGREGANDO RC AL OBRA
                  </Text>
                </View>
              </View>
            </View>
            {elementoSeleccionado ? (
              <View style={styles.detallesItemContainer}>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    paddingHorizontal: 0,
                  }}
                >
                  <Text style={commonStyles.campoCodigo}>
                    {elementoSeleccionado.IDRVariante}{' '}
                  </Text>
                  <Text
                    style={[
                      commonStyles.campoCodigo2,
                      { flex: 1, flexShrink: 1, textTransform: 'lowercase' },
                    ]}
                    numberOfLines={3}
                    ellipsizeMode="tail"
                  >
                    {elementoSeleccionado.SobreGrupo} |{' '}
                    {elementoSeleccionado.Grupo} |{' '}
                    {elementoSeleccionado.SubGrupo}
                  </Text>
                </View>

                <Text
                  style={{
                    fontSize: 14,
                    fontFamily: 'FiraSans_400Regular',
                    fontWeight: 'bold',
                  }}
                  numberOfLines={2}
                >
                  {elementoSeleccionado.RVariante}
                </Text>
                <Text
                  style={{
                    fontSize: 16,
                    fontFamily: 'FiraSans_400Regular',
                    fontWeight: 'bold',
                    textAlign: 'center',
                  }}
                >
                  Precio: ${Number(elementoSeleccionado.Precio ?? 0).toFixed(2)} x{' '}
                  {elementoSeleccionado.umedicion} (Perfil salarial: {elementoSeleccionado.perfilsalarial_id ?? 'N/A'})
                </Text>
              </View>
            ) : null}

            {obras ? (
              <View style={styles.detallesItemContainer}>
                <Text style={styles.label}>Obra</Text>
                <View style={styles.pickerWrapper}>
                  <Picker
                    selectedValue={obra_id}
                    onValueChange={(value) => actualizarObraId(value)}
                  >
                    {obras.map((obra) => (
                      <Picker.Item
                        key={obra.id}
                        label={obra.obra}
                        value={obra.id}
                      />
                    ))}
                  </Picker>
                </View>

                <Text style={styles.label}>Objeto de Obra</Text>
                <View style={styles.pickerWrapper}>
                  <Picker
                    selectedValue={objetodeobra_id}
                    onValueChange={(value) => actualizarObjetodeobraId(value)}
                  >
                    {(objetosdeobras ?? []).map((oo) => (
                      <Picker.Item
                        key={oo.id}
                        label={oo.objetodeobra}
                        value={oo.id}
                      />
                    ))}
                  </Picker>
                </View>

                <Text style={styles.label}>Cantidad</Text>
                <TextInput
                  style={styles.input}
                  keyboardType="numeric"
                  value={cantidad}
                  onChangeText={(text) => setCantidad(text)}
                />

                <Text style={styles.label}>Ir a los detalles de la obra</Text>

                <View style={commonStyles.buttonsRow}>
                  <TouchableOpacity
                    style={commonStyles.buttonAgregar}
                    onPress={handleAgregarRCalObra}
                  >
                    <Text style={commonStyles.buttonTextAgregar}>
                      {' '}
                      AGREGAR{' '}
                    </Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : null}
          </View>
        </View>
      </Modal>

      {/* ===== MODAL DATOS DEL OBJETO DE OBRA ===== */}
      <Modal
        visible={modalDatosObjetoVisible}
        transparent
        animationType="slide"
        onRequestClose={cerrarDatosObjetoDeObra}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <Text style={styles.modalTitle}>Datos del objeto de obra</Text>
            <Text style={styles.objetoDatosNombre}>{objetoDatos?.objetodeobra}</Text>
            <Text style={styles.label}>Cantidad del objeto</Text>
            <TextInput
              accessibilityLabel="Cantidad del objeto de obra"
              style={styles.input}
              keyboardType="decimal-pad"
              value={cantidadObjeto}
              onChangeText={setCantidadObjeto}
            />
            <Text style={styles.label}>Unidad de medida</Text>
            <View style={styles.pickerWrapper}>
              <NativePicker
                selectedValue={unidadObjeto}
                onValueChange={(value) => setUnidadObjeto(String(value))}
              >
                {unidadesMedidaObjeto.map((unidad) => (
                  <NativePicker.Item
                    key={unidad.um}
                    label={`${unidad.unidadmedida || unidad.um}${unidad.umedicion ? ` (${unidad.umedicion})` : ''}`}
                    value={String(unidad.um)}
                  />
                ))}
              </NativePicker>
            </View>
            <Text style={styles.objetoDatosImporte}>
              Precio unitario calculado: $
              {Number(
                totalesPorObjeto.get(String(objetoDatos?.objetodeobra_id)) ?? 0
              ).toFixed(2)}
            </Text>
            <Text style={styles.objetoDatosImporte}>
              Importe estimado: $
              {(
                Number(cantidadObjeto.trim().replace(',', '.')) *
                Number(totalesPorObjeto.get(String(objetoDatos?.objetodeobra_id)) ?? 0)
              ).toFixed(2)}
            </Text>
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={commonStyles.buttonAgregar}
                onPress={guardarDatosDelObjetoDeObra}
              >
                <Text style={commonStyles.buttonTextAgregar}>GUARDAR</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={commonStyles.buttonCancelar}
                onPress={cerrarDatosObjetoDeObra}
              >
                <Text style={commonStyles.buttonTextAgregar}>CANCELAR</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ===== MODAL CAMBIAR OBJETO DE OBRA ===== */}
      <Modal
        visible={modalCambiarOOVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setModalCambiarOOVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <Text style={styles.modalTitle}>Cambiar objeto de obra</Text>
            <NativePicker
              selectedValue={objetoDestino}
              onValueChange={(v) => setObjetoDestino(v)}
            >
              {objetosDeObra.map(o => (
                <NativePicker.Item key={o.id} label={o.objetodeobra} value={String(o.id)} />
              ))}
            </NativePicker>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 }}>
              <TouchableOpacity onPress={() => setModalCambiarOOVisible(false)}>
                <Text>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setModalCambiarOOVisible(false)}>
                <Text>Cerrar</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* ===== MODAL EXPORTAR ===== */}
      <Modal
        visible={exportacionVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!exportando) setExportacionVisible(false);
        }}
      >
        <View style={styles.exportModalOverlay}>
          <View style={styles.exportModalContainer}>
            <Text style={styles.exportModalTitle}>
              Exportar Listado de Cantidades
            </Text>
            <Text style={styles.exportModalMessage}>
              {exportando
                ? 'Generando el archivo Excel...'
                : exportacionError ||
                  exportacionMensaje ||
                  '¿Qué deseas hacer con el archivo Excel?'}
            </Text>
            {!exportando && !exportacionError && !exportacionMensaje && (
              <View style={styles.exportModalActions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => exportarListado('guardar')}
                  style={[styles.exportModalButton, styles.exportSaveButton]}
                >
                  <Text style={styles.exportModalButtonText}>
                    Guardar en el teléfono
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => exportarListado('compartir')}
                  style={[styles.exportModalButton, styles.exportShareButton]}
                >
                  <Text style={styles.exportModalButtonText}>
                    Enviar por WhatsApp
                  </Text>
                </Pressable>
              </View>
            )}
            {!exportando && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setExportacionVisible(false)}
                style={styles.exportModalCancel}
              >
                <Text style={styles.exportModalCancelText}>
                  {exportacionError || exportacionMensaje ? 'Cerrar' : 'Cancelar'}
                </Text>
              </Pressable>
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  resumenContainer2: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginVertical: 6,
  },
  gradienteResumenContainer: {
    alignItems: 'center',
    borderRadius: 5,
    padding: 10,
    width: '30%',
    marginBottom: 10,
    marginHorizontal: 2,
  },
  pickerWrapper: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 5,
    marginTop: 4,
    backgroundColor: '#fff',
    overflow: 'hidden',
  },
  headerContainer: {
    padding: 16,
    backgroundColor: '#4b86b4',
    marginBottom: 16,
    borderRadius: 10,
  },
  detallesItemContainer: {
    backgroundColor: '#fff',
    borderRadius: 5,
    paddingHorizontal: 10,
    margin: 5,
  },
  contentContainer: {
    flex: 1,
    backgroundColor: 'white',
    marginTop: 10,
  },
  headerFiltro: {
    color: '#192f6a',
    marginLeft: 5,
    paddingHorizontal: 10,
    marginBottom: 0,
    fontFamily: 'FiraSans_400Regular',
    fontSize: 16,
    fontWeight: 'bold',
  },
  botonModoReducido: {
    backgroundColor: '#e8f0fe',
    borderWidth: 1,
    borderColor: '#4b86b4',
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    alignSelf: 'flex-start',
  },
  botonModoReducidoTexto: {
    color: '#192f6a',
    fontSize: 13,
    fontWeight: '600',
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
    marginHorizontal: 20,
  },
  resumenNumero: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  headerText: {
    color: '#192f6a',
    marginLeft: 15,
    fontWeight: 'bold',
  },
  headerText2: {
    color: '#192f6a',
    marginLeft: 15,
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
  input: {
    borderWidth: 1,
    borderColor: '#999',
    borderRadius: 6,
    marginBottom: 8,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  label: {
    fontSize: 16,
    marginBottom: 8,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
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
  modalOverlay2: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
  },
  modalContainer2: {
    backgroundColor: 'white',
    padding: 20,
    flex: 1,
    width: '100%',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 12,
    textAlign: 'center',
  },
  pickerContainer: {
    borderWidth: 1,
    borderColor: '#999',
    borderRadius: 6,
    marginBottom: 8,
    overflow: 'hidden',
  },
  pickerLabel: {
    paddingLeft: 4,
    color: 'gray',
  },
  pickerIOS: {
    height: 150,
  },
  pickerAndroid: {
    height: 50,
    width: '100%',
  },
  texto: {
    fontFamily: 'FiraSans_400Regular',
    fontSize: 18,
  },
  listModeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    paddingHorizontal: 15,
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    justifyContent: 'space-between'
  },
  assignedListTitle: {
    justifyContent: 'space-between',
    flexShrink: 1,
    flexDirection: 'row',
    paddingHorizontal: 15
  },
  objetosResumen: {
    marginTop: 8,
    marginBottom: 8,
  },
  objetosResumenTitle: {
    color: '#667085',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    paddingHorizontal: 12,
    paddingBottom: 5,
  },
  objetosResumenLista: {
    paddingHorizontal: 8,
    gap: 8,
  },
  objetoResumenCard: {
    width: 230,
    padding: 10,
    borderWidth: 1,
    borderColor: '#dce4f0',
    borderRadius: 8,
    backgroundColor: '#f8faff',
  },
  objetoResumenNombre: {
    color: '#192f6a',
    fontSize: 14,
    fontWeight: '700',
    minHeight: 34,
  },
  objetoResumenDetalle: {
    color: '#475467',
    fontSize: 12,
    marginTop: 3,
  },
  objetoResumenImporte: {
    color: '#192f6a',
    fontSize: 13,
    fontWeight: '700',
    marginTop: 4,
  },
  objetoResumenEditar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 34,
    marginTop: 8,
    borderRadius: 5,
    backgroundColor: '#4b86b4',
  },
  objetoResumenEditarTexto: {
    color: '#ffffff',
    fontSize: 12,
    fontWeight: '600',
  },
  objetoDatosNombre: {
    color: '#192f6a',
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 8,
  },
  objetoDatosImporte: {
    color: '#475467',
    fontSize: 14,
    marginTop: 8,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 10,
    marginTop: 16,
  },
  exportButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#217346',
    borderRadius: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginLeft: 8,
  },
  exportObjetoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#192f6a',
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 6,
    marginLeft: 8,
    marginTop: 4,
  },
  importObjetoButton: {    
    backgroundColor: '#e67e22',
     flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginLeft: 2,
  },
  exportButtonText: {
    color: '#ffffff',
    fontWeight: 'bold',
    marginLeft: 6,
  },
  listModeButton: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: 5,
  },
  listModeButtonActive: {
    backgroundColor: '#192f6a',
  },
  listModeText: {
    color: '#192f6a',
    fontWeight: 'bold',
  },
  listModeTextActive: {
    color: 'white',
  },
  objetoObraHeading: {
    flex: 1,
    color: '#192f6a',
    fontSize: 16,
    fontWeight: 'bold',
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 4,
  },
  objetoObraHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 8,
  },
  swipeDeleteAction: {
    backgroundColor: '#c62828',
    justifyContent: 'center',
    alignItems: 'center',
    width: 50,
    marginVertical: 4,
    borderRadius: 6,
    marginHorizontal: 2
  },
  swipeMoveActionUp: {
    backgroundColor: '#4b86b4',
    justifyContent: 'center',
    alignItems: 'center',
    width: 30,
    marginTop: 4,
    marginBottom: -4,
    borderRadius: 6,
    marginHorizontal: 2
  },
  swipeMoveActionDown: {
    backgroundColor: '#4b86b4',
    justifyContent: 'center',
    alignItems: 'center',
    width: 30,
    marginBottom: 4,
    marginTop: -4,
    borderRadius: 6,
    marginHorizontal: 2
  },
  swipeDesglozarAction: {
    backgroundColor: '#e67e22',
    justifyContent: 'center',
    alignItems: 'center',
    width: 30,
    height: 30,
    marginVertical: 5,
    borderRadius: 6,
    marginHorizontal: 2
  },
  swipeChangeOOAction: {
    backgroundColor: '#4b86b4',
    justifyContent: 'center',
    alignItems: 'center',
    width: 30,
    marginVertical: 4,
    borderRadius: 6,
    paddingHorizontal: 6,
    marginHorizontal: 2
  },
  deleteObjectButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  deleteObjectButtonText: {
    color: '#c62828',
    fontSize: 13,
    fontWeight: '600',
  },
  deleteLineButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  assignedItem: {
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  assignedLineHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  assignedCard: {
    position: 'relative',
  },
  conMaterialesBadge: {
    position: 'absolute',
    top: 3,
    right: 4,
    zIndex: 1,
    borderRadius: 5,
    padding: 2,
    backgroundColor: '#2173468f',
  },
  conMaterialesBadgeText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  conMaterialesBadgeReducido: {
    top: 2,
    right: 3,
    padding: 1,
  },
  conMaterialesBadgeTextReducido: {
    fontSize: 9,
    lineHeight: 11,
  },
  assignedHierarchy: {
    flex: 1,
    flexShrink: 1,
    color: '#555',
    fontSize: 12,
    lineHeight: 14,
  },
  assignedQuantity: {
    color: '#192f6a',
    fontWeight: 'bold',
  },
  assignedDescription: {
    fontSize: 14,
    fontFamily: 'FiraSans_400Regular',
  },
  assignedPrice: {
    fontSize: 14,
    marginTop: 0,
    paddingRight: 5,
  },
  subetapa: {
    fontSize: 12,
    marginTop: 0,
    paddingRight: 5,
  },
  assignedNotes: {
    fontSize: 12,
    color: '#555',
    marginTop: 0,
  },
  
  suministroAsignado: {    
    marginTop: 0,
  },
  exportModalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 20,
  },
  exportModalContainer: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#ffffff',
    borderRadius: 10,
    padding: 20,
  },
  exportModalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#192f6a',
    textAlign: 'center',
    marginBottom: 12,
  },
  exportModalMessage: {
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 16,
  },
  exportModalActions: {
    gap: 10,
  },
  exportModalButton: {
    alignItems: 'center',
    borderRadius: 6,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  exportSaveButton: {
    backgroundColor: '#217346',
  },
  exportShareButton: {
    backgroundColor: '#192f6a',
  },
  exportModalButtonText: {
    color: '#ffffff',
    fontWeight: 'bold',
  },
  exportModalCancel: {
    alignItems: 'center',
    marginTop: 14,
    paddingVertical: 8,
  },
  exportModalCancelText: {
    color: '#555555',
    fontWeight: '600',
  },
  importModalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 20,
  },
  importModalContainer: {
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#ffffff',
    borderRadius: 10,
    padding: 20,
  },
  importProgressOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 20,
  },
  importProgressContainer: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    backgroundColor: '#ffffff',
    borderRadius: 12,
    padding: 24,
  },
  importProgressTitle: {
    marginTop: 14,
    color: '#192f6a',
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  importProgressHint: {
    marginTop: 14,
    color: '#667085',
    fontSize: 12,
    textAlign: 'center',
  },
  importModalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#e67e22',
    textAlign: 'center',
    marginBottom: 12,
  },
  importModalMessage: {
    fontSize: 15,
    textAlign: 'center',
    marginBottom: 16,
  },
  importModalActions: {
    gap: 10,
  },
  importModalButton: {
    alignItems: 'center',
    borderRadius: 6,
    paddingVertical: 12,
    paddingHorizontal: 10,
  },
  importSaveButton: {
    backgroundColor: '#e67e22',
  },
  importModalButtonText: {
    color: '#ffffff',
    fontWeight: 'bold',
  },
  importModalCancel: {
    alignItems: 'center',
    marginTop: 14,
    paddingVertical: 8,
  },
  importModalCancelText: {
    color: '#555555',
    fontWeight: '600',
  },
  emptyAssignedList: {
    textAlign: 'center',
    color: '#666',
    padding: 20,
  },
  cabecera: {
    color: '#192f6a',
    fontWeight: 'bold',
  },
});


//<row r="5"><c r="A5"><v>4</v></c><c r="B5"><v>1001</v></c><c r="C5"><v>11141</v></c><c r="D5" t="inlineStr"><is><t xml:space="preserve">ABRAZADERA GALVANIZADA SENCILLA DE UN TORNILLO 1&quot;</t></is></c><c r="E5" t="inlineStr"><is><t xml:space="preserve">DE MARABU CLARO, MANUAL</t></is></c><c r="F5"><v>1</v></c><c r="G5" t="inlineStr"><is><t xml:space="preserve">u</t></is></c><c r="H5"><v>25.110001</v></c><c r="I5" t="inlineStr"><is><t xml:space="preserve">1</t></is></c><c r="J5"><v>25.110001</v></c></row>