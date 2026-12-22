import { useState, useRef, useEffect,  useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import {
  ActivityIndicator,
  View, ScrollView, StyleSheet,
  TouchableOpacity, Pressable
} from 'react-native';
import { Alert } from '../utils/notifications';
import Modal from './NotificationModal';
import { Swipeable, RectButton } from 'react-native-gesture-handler';
import { AppText as Text, AppTextInput as TextInput, AppButton as Button } from './AppText';

import { Picker  } from '@react-native-picker/picker';
import { useSQLiteContext } from 'expo-sqlite';
import { Link, useRouter  } from 'expo-router';
import { Asset } from 'expo-asset';
import { FontAwesome5 } from '@expo/vector-icons';
import { commonStyles } from '../styles/commonStyles.js'
import ScreenHeader from './ScreenHeader';
import { useLicencia, LICENCIA_ESTADOS } from '../contexts/LicenciaContext.js';

import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
//import * as Sharing from 'expo-sharing';

import { Platform } from 'react-native';
//import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import PizZip from 'pizzip';
import Docxtemplater from 'docxtemplater';

import CryptoJS from 'crypto-js';
import { Buffer } from 'buffer';
import {
  actualizarImportesMOPartidaDetalles,
  actualizarPrecioObra,
  contarObrasFiltradas,
  establecerObraActiva,
  insertarDetallesPartidaPlantilla,
  obtenerIncrementoPerfilSalarial,
  obtenerObras,
  obtenerObrasFiltradas,
  obtenerRenglonesAsignados,
  recalcularListadoCantidadesParaObra,
} from '../db/database';
import { usePersistentListSearch } from '../utils/usePersistentListSearch';
global.Buffer = global.Buffer || Buffer;


const TABLA_ID = 'OB';
const LIMITE = 50;
const obtenerPerfilPredeterminado = (perfiles) =>
  perfiles.find((perfil) => Number(perfil.Activo) === 1) ?? perfiles[0] ?? null;

export default function ObrasScreen() {

  const router = useRouter();
  const db = useSQLiteContext();
  const { lalicencia, licenciaEstado } = useLicencia();
  const [obras, setObras] = useState([]);
  const [precioObra, setPrecioObra] = useState(0);
  const [modalVisible, setModalVisible] = useState(false);
  const [editarId, setEditarId] = useState(null);
  const [obraId, setObraId] = useState(null);
  const [duplicarModalVisible, setDuplicarModalVisible] = useState(false);
  const [duplicarFormData, setDuplicarFormData] = useState({ codigo: '', obra: '' });
  const [obraADuplicar, setObraADuplicar] = useState(null);
  const [clientes, setClientes] = useState([]);
  const [perfilsalariales, setPerfilsalariales] = useState([]);
  const [showLicenseAlert, setShowLicenseAlert] = useState(false);
  const [offset, setOffset] = useState(0);
  const [hayMas, setHayMas] = useState(true);
  const [todos, setTodos] = useState(0);
  const cargandoRef = useRef(false);
  const consultaRef = useRef(0);
  const { busqueda, cambiarBusqueda, busquedaCargada } = usePersistentListSearch(
    db,
    TABLA_ID,
    TABLA_ID,
    'obras'
  );
  const [exportando, setExportando] = useState(false);
  const [exportacionMensaje, setExportacionMensaje] = useState('');
  const [exportacionError, setExportacionError] = useState('');
  const [recalculandoPerfil, setRecalculandoPerfil] = useState(false);
  const [recalculoEtapa, setRecalculoEtapa] = useState('');
  const [renglonesRecalculados, setRenglonesRecalculados] = useState(0);
  const [totalRenglonesRecalcular, setTotalRenglonesRecalcular] = useState(0);
  const guardandoObraRef = useRef(false);

  const cargarInicial = useCallback(async (estaActiva = () => true) => {
    try {
      const [primeros, total, totalObras] = await Promise.all([
        obtenerObrasFiltradas(db, TABLA_ID, LIMITE, 0, busqueda),
        contarObrasFiltradas(db, TABLA_ID, busqueda),
        db.getFirstAsync('SELECT COUNT(*) AS total FROM obras'),
      ]);

      if (!estaActiva()) return;

      setTodos(total);
      setResumen({ totalObras: totalObras?.total ?? 0 });
      setObras(primeros);
      setOffset(primeros.length);
      setHayMas(primeros.length < total);
    } catch (error) {
      if (estaActiva()) {
        const detalle = error instanceof Error ? error.message : JSON.stringify(error);
        Alert.alert('Error', `No se pudieron cargar las obras. ${detalle || String(error)}`);
      }
    }
  }, [db, busqueda]);

  const preguntarDestinoExportacion = (obra) => {
    if (obra?.id == null) {
      Alert.alert('Error', 'No se pudo identificar la obra para exportar.');
      return;
    }

    setObraId(obra?.id);
    setPrecioObra(obra?.precio_asignado);
    setExportacionMensaje('');
    setExportacionError('');
    Alert.alert(
      'Exportar listado de cantidades',
      '¿Qué deseas hacer con el documento Word?',
      [
        { text: 'Guardar en el teléfono', onPress: () => exportarListado(obra.id, 'guardar') },
        { text: 'Enviar por WhatsApp', onPress: () => exportarListado(obra.id, 'compartir') },
        { text: 'Cancelar', style: 'cancel' },
      ]
    );
  };

  const handlePartidaDetalles = (obra) => {
    if (!obra?.id) {
      Alert.alert('Error', 'No se pudo identificar la obra para mostrar sus partidas.');
      return;
    }

    router.push({
      pathname: '/PartidaDetalles',
      params: { obraId: String(obra.id) },
    });
  };


  const loadClientes = useCallback(async (estaActiva = () => true) => {
    try {
      const lista = await db.getAllAsync('SELECT * FROM clientes ORDER BY cliente');
      if (!estaActiva()) return;

      setClientes(lista);
      setFormData((actual) => {
        if (lista.some((cliente) => String(cliente.id) === String(actual.cliente_id))) {
          return actual;
        }
        return { ...actual, cliente_id: lista[0] ? String(lista[0].id) : '' };
      });
    } catch (error) {
      if (estaActiva()) {
        const detalle = error instanceof Error ? error.message : String(error);
        Alert.alert('Error', `No se pudieron cargar los clientes. ${detalle}`);
      }
    }
  }, [db]);

  const loadPerfiles = useCallback(async (estaActiva = () => true) => {
    try {
      const lista = await db.getAllAsync('SELECT * FROM perfilsalarial ORDER BY IDPerfilSalarial');
      if (!estaActiva()) return;
      setPerfilsalariales(lista);
      setFormData((actual) => {
        if (
          lista.some(
            (perfil) =>
              String(perfil.IDPerfilSalarial) === String(actual.perfilsalarial_id)
          )
        ) {
          return actual;
        }
        const perfilPredeterminado = obtenerPerfilPredeterminado(lista);
        return {
          ...actual,
          perfilsalarial_id: perfilPredeterminado
            ? String(perfilPredeterminado.IDPerfilSalarial)
            : '',
        };
      });
    } catch (error) {
      if (estaActiva()) {
        const detalle = error instanceof Error ? error.message : String(error);
        Alert.alert('Error', `No se pudieron cargar los perfiles salariales. ${detalle}`);
      }
    }
  }, [db]);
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

  useFocusEffect(
    useCallback(() => {
      let estaActiva = true;
      loadClientes(() => estaActiva);
      loadPerfiles(() => estaActiva);
      return () => {
        estaActiva = false;
      };
    }, [loadClientes, loadPerfiles])
  );

  useEffect(() => {
    setShowLicenseAlert(isPremiumDisabled() || lalicencia?.licenseKey === 'TRIAL');
  }, [lalicencia, licenciaEstado]);

  const cargarMas = async () => {
    if (cargandoRef.current || !hayMas || !busquedaCargada) return;
    const consultaId = consultaRef.current;
    cargandoRef.current = true;
    try {
      const nuevos = await obtenerObrasFiltradas(db, TABLA_ID, LIMITE, offset, busqueda);
      if (consultaId !== consultaRef.current) return;
      setObras(prev => [...prev, ...nuevos]);
      setOffset(prev => prev + nuevos.length);
      setHayMas(nuevos.length > 0 && offset + nuevos.length < todos);
    } catch (error) {
      if (consultaId === consultaRef.current) {
        const detalle = error instanceof Error ? error.message : JSON.stringify(error);
        Alert.alert('Error', `No se pudieron cargar más obras. ${detalle || String(error)}`);
      }
    } finally {
      if (consultaId === consultaRef.current) cargandoRef.current = false;
    }
  };

  const activarObra = async (obra) => {
    try {
      await establecerObraActiva(db, obra.id);
      await cargarInicial();
    } catch (error) {
      const detalle = error instanceof Error ? error.message : JSON.stringify(error);
      Alert.alert('Error', `No se pudo activar la obra. ${detalle || String(error)}`);
    }
  };


  // Función para determinar si la licencia está vencida (deshabilita todas las operaciones)
  const isLicenseExpired = () => {
    return licenciaEstado === LICENCIA_ESTADOS.TRIAL_VENCIDA ||
           licenciaEstado === LICENCIA_ESTADOS.ORIGINAL_VENCIDA;
  };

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

  // Función para obtener el mensaje de alerta según el estado
  const getLicenseAlertMessage = () => {
    switch (licenciaEstado) {
      case LICENCIA_ESTADOS.SIN_LICENCIA:
        return 'Las opciones de duplicar obra e importar obra requieren una licencia válida. Adquiera una licencia para desbloquear estas funciones.';
      
      case LICENCIA_ESTADOS.TRIAL_VENCIDA:
        return 'Su licencia de prueba ha expirado. Las operaciones con obras (crear, editar, duplicar, importar y exportar a word) han sido deshabilitadas hasta que adquiera una licencia válida.';
      
      case LICENCIA_ESTADOS.ORIGINAL_VENCIDA:
        return 'Su licencia original ha expirado. Las operaciones con obras (crear, editar, duplicar, importar y exportar a word) han sido deshabilitadas hasta que renueve su licencia.';
      
      case LICENCIA_ESTADOS.ERROR:
        return 'Error en la verificación de licencia. Las opciones con obras de crear, editar, duplicar, importar y exportar a word están temporalmente deshabilitadas. Contacte al soporte técnico.';
      
      case LICENCIA_ESTADOS.TRIAL_ACTIVA:
        return 'Está utilizando una licencia de prueba. Las opciones de duplicar obra e importar obra no están disponibles durante este período, adquiera una licencia válida para habilitarlas.';
      
      case LICENCIA_ESTADOS.ORIGINAL_ACTIVA:
        return 'Licencia activa. Todas las funciones están disponibles.';
      
      default:
        return 'Las opciones de duplicar obra e importar obra han sido deshabilitadas hasta que adquiera una licencia válida.';
    }
  };

  // Función para obtener el título de la alerta según el estado
  const getLicenseAlertTitle = () => {
    switch (licenciaEstado) {
      case LICENCIA_ESTADOS.SIN_LICENCIA:
        return 'Licencia Requerida';
      
      case LICENCIA_ESTADOS.TRIAL_VENCIDA:
        return 'Licencia de Prueba Expirada';
      
      case LICENCIA_ESTADOS.ORIGINAL_VENCIDA:
        return 'Licencia Original Expirada';
      
      case LICENCIA_ESTADOS.ERROR:
        return 'Error de Licencia';
      
      case LICENCIA_ESTADOS.TRIAL_ACTIVA:
        return 'Licencia de Prueba Activa';
      
      case LICENCIA_ESTADOS.ORIGINAL_ACTIVA:
        return 'Licencia Activa';
      
      default:
        return 'Licencia no activa';
    }
  };
  

  const [resumen, setResumen] = useState({
    totalObras: 0,
    totalValor: 0,
  });

  const defaultForm = {
    codigo: '',
    cliente_id: '',
    obra: '',
    p100utilidades: '15',
    p100impuestos: '10',
    p100vacaciones: '9.09',
    p100contribuciones: '14',
    p100gastos: '1',
    p100gastosgeneralesadministracion: '0',
    p100impuestosft: '5',
    p100osde: '0',
    perfilsalarial_id: '',
    observaciones: '',
  };

  const [formData, setFormData] = useState(defaultForm);

  const resetForm = () => {
    const perfilPredeterminado = obtenerPerfilPredeterminado(perfilsalariales);
    setFormData({
      ...defaultForm,
      cliente_id: clientes.length > 0 ? String(clientes[0].id) : '',
      perfilsalarial_id: perfilPredeterminado
        ? String(perfilPredeterminado.IDPerfilSalarial)
        : '',
    });
  };

  const abrirNuevoObra = () => {
    setEditarId(null);
    resetForm();
    setModalVisible(true);
  };

  const handleChange = (key, value) => {
    setFormData(prev => ({ ...prev, [key]: value }));
  };

  const handleChangeDuplicar = (key, value) => {
    setDuplicarFormData(prev => ({ ...prev, [key]: value }));
  };

  async function GuardarObra() {  
    if (guardandoObraRef.current) return;
    const codigo = formData.codigo.trim();
    const nombre = formData.obra.trim();
    const clienteId = Number(formData.cliente_id);
    if (!codigo || !nombre || !Number.isInteger(clienteId) || clienteId <= 0) {
      Alert.alert('Validación', 'Debe completar Código, Obra y Cliente');
      return;
    }

    const leerNumero = (valor, etiqueta, valorVacio = 0) => {
      if (String(valor ?? '').trim() === '') return valorVacio;
      const numero = Number(String(valor).replace(',', '.'));
      if (!Number.isFinite(numero)) {
        Alert.alert('Validación', `El campo "${etiqueta}" debe ser un número válido.`);
        return null;
      }
      return numero;
    };
    
    const utilidades = leerNumero(formData.p100utilidades, 'Porcentaje Utilidades');
    const impuestos = leerNumero(formData.p100impuestos, 'Porcentaje Impuestos');
    const vacaciones = leerNumero(formData.p100vacaciones, 'Porcentaje Vacaciones');
    const contribuciones = leerNumero(formData.p100contribuciones, 'Porcentaje Contribuciones');
    const gastos = leerNumero(
      formData.p100gastos,
      'Gastos asociados a la producción'
    );
    const gastosGeneralesAdministracion = leerNumero(
      formData.p100gastosgeneralesadministracion,
      'Gastos generales y de administración'
    );
    const impuestosFt = leerNumero(formData.p100impuestosft, 'Porcentaje Impuestos FT');
    const osde = leerNumero(
      formData.p100osde,
      'Gastos por financiamiento entregado a la OSDE'
    );
    const valoresNumericos = [
      utilidades,
      impuestos,
      vacaciones,
      contribuciones,
      gastos,
      gastosGeneralesAdministracion,
      impuestosFt,
      osde,
    ];
    if (valoresNumericos.some((valor) => valor === null)) return;
    const perfilSalarialId = formData.perfilsalarial_id
      ? Number(formData.perfilsalarial_id)
      : null;
    if (perfilSalarialId !== null && !Number.isSafeInteger(perfilSalarialId)) {
      Alert.alert('Validación', 'Seleccione un perfil salarial válido.');
      return;
    }

    guardandoObraRef.current = true;
    try {
      const parametros = [
        codigo,
        nombre,
        clienteId,
        formData.observaciones.trim(),
        'ax6',
        ...valoresNumericos,
        perfilSalarialId,
      ];
  
      if (editarId != null) {
        const obraAntes = await db.getFirstAsync(
          'SELECT perfilsalarial_id FROM obras WHERE id = ?',
          editarId
        );
        if (!obraAntes) {
          throw new Error(`No se encontró la obra ${editarId}.`);
        }

        let perfilSalarialCambio =
          String(obraAntes.perfilsalarial_id ?? '') !==
          String(perfilSalarialId ?? '');
        let recalculoVisible = perfilSalarialCambio;
        if (perfilSalarialCambio) {
          setRecalculandoPerfil(true);
          setRecalculoEtapa('Preparando el recálculo del perfil salarial...');
          setRenglonesRecalculados(0);
          setTotalRenglonesRecalcular(0);
          await new Promise((resolve) => setTimeout(resolve, 50));
        }

        await db.withTransactionAsync(async () => {
          const obraActual = await db.getFirstAsync(
            'SELECT perfilsalarial_id FROM obras WHERE id = ?',
            editarId
          );
          if (!obraActual) {
            throw new Error(`No se encontró la obra ${editarId}.`);
          }

          perfilSalarialCambio =
            String(obraActual.perfilsalarial_id ?? '') !==
            String(perfilSalarialId ?? '');
          let factorImporteMO = 1;
          if (perfilSalarialCambio) {
            if (!recalculoVisible) {
              setRecalculandoPerfil(true);
              recalculoVisible = true;
              await new Promise((resolve) => setTimeout(resolve, 50));
            }
            const incrementoAnterior = await obtenerIncrementoPerfilSalarial(
              db,
              obraActual.perfilsalarial_id
            );
            const incrementoNuevo = await obtenerIncrementoPerfilSalarial(
              db,
              perfilSalarialId
            );
            factorImporteMO =
              incrementoAnterior === 0
                ? 1
                : incrementoNuevo / incrementoAnterior;
          }

          await db.runAsync(
            `UPDATE obras SET
               codigo = ?, obra = ?, cliente_id = ?,observaciones = ?, autor = ?, p100utilidades = ?, p100impuestos = ?,
               p100vacaciones = ?, p100contribuciones = ?, p100gastos = ?,
               p100gastosgeneralesadministracion = ?, p100impuestosft = ?, p100osde = ?,
               perfilsalarial_id = ?
             WHERE id = ?`,
            ...parametros,
            editarId
          );

          if (perfilSalarialCambio) {
            const informarAvance = async (etapa, completados, total) => {
              const intervalo = Math.max(1, Math.ceil(total / 20));
              if (
                completados === 1 ||
                completados % intervalo === 0 ||
                completados === total
              ) {
                setRecalculoEtapa(etapa);
                setRenglonesRecalculados(completados);
                setTotalRenglonesRecalcular(total);
                await new Promise((resolve) => setTimeout(resolve, 0));
              }
            };

            setRecalculoEtapa('Recalculando el Listado de cantidades...');
            setRenglonesRecalculados(0);
            setTotalRenglonesRecalcular(0);
            await new Promise((resolve) => setTimeout(resolve, 0));
            await recalcularListadoCantidadesParaObra(
              db,
              editarId,
              (completados, total) =>
                informarAvance(
                  'Recalculando el Listado de cantidades...',
                  completados,
                  total
                )
            );
            /*
            setRecalculoEtapa('Actualizando los importes MO de las partidas...');
            setRenglonesRecalculados(0);
            setTotalRenglonesRecalcular(0);
            await new Promise((resolve) => setTimeout(resolve, 0));
            await actualizarImportesMOPartidaDetalles(
              db,
              editarId,
              factorImporteMO,
              (completados, total) =>
                informarAvance(
                  'Actualizando los importes MO de las partidas...',
                  completados,
                  total
                )
            );
            */
          } else {
            await actualizarPrecioObra(db, editarId);
          }
        });

        setModalVisible(false);
        setEditarId(null);
        resetForm();
        await cargarInicial();
        Alert.alert('Éxito', 'Obra actualizada correctamente.');
      } else {
        let obraId;
        await db.withTransactionAsync(async () => {
          const result = await db.runAsync(
            `INSERT INTO obras
              (codigo, obra, cliente_id, observaciones, autor, p100utilidades, p100impuestos,
               p100vacaciones, p100contribuciones, p100gastos,
               p100gastosgeneralesadministracion, p100impuestosft, p100osde,
               perfilsalarial_id
                )
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            ...parametros
          );
          obraId = result.lastInsertRowId;

          await insertarDetallesPartidaPlantilla(db, obraId);

          await db.runAsync(
            `UPDATE generales SET obra_activa = ?`, [obraId]
          );

          await actualizarPrecioObra(db, obraId); 
        });
        Alert.alert('Éxito', 'Obra agregada correctamente.');
      }

      setModalVisible(false);
      setEditarId(null);
      resetForm();
      await cargarInicial();
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      Alert.alert('Error', `No se pudo guardar la obra. ${detalle}`);
    } finally {
      guardandoObraRef.current = false;
      setRecalculandoPerfil(false);
      setRecalculoEtapa('');
      setRenglonesRecalculados(0);
      setTotalRenglonesRecalcular(0);
    }
  }

  function handleEditarObra(obra) {
    const clienteExiste =
      obra.cliente_id != null &&
      (!clientes.length ||
        clientes.some((cliente) => String(cliente.id) === String(obra.cliente_id)));
    const perfilExiste =
      obra.perfilsalarial_id != null &&
      (!perfilsalariales.length ||
        perfilsalariales.some(
          (perfil) => String(perfil.IDPerfilSalarial) === String(obra.perfilsalarial_id)
        ));
    const perfilPredeterminado = obtenerPerfilPredeterminado(perfilsalariales);

    setFormData({
      ...defaultForm,
      codigo: obra.codigo ?? '',
      obra: obra.obra ?? '',
      cliente_id: clienteExiste
        ? String(obra.cliente_id)
        : clientes[0]
          ? String(clientes[0].id)
          : '',
      p100utilidades: String(obra.p100utilidades ?? 15),
      p100impuestos: String(obra.p100impuestos ?? 10),
      p100vacaciones: String(obra.p100vacaciones ?? 9.09),
      p100contribuciones: String(obra.p100contribuciones ?? 14),
      p100gastos: String(obra.p100gastos ?? 1),
      p100gastosgeneralesadministracion: String(
        obra.p100gastosgeneralesadministracion ?? 0
      ),
      p100impuestosft: String(obra.p100impuestosft ?? 5),
      p100osde: String(obra.p100osde ?? 0),
      perfilsalarial_id: perfilExiste
        ? String(obra.perfilsalarial_id)
        : perfilPredeterminado
          ? String(perfilPredeterminado.IDPerfilSalarial)
          : '',
      observaciones: obra.observaciones ?? '',
    });
    setEditarId(obra.id);
    setModalVisible(true);
  }

  const cancelarFormulario = () => {
    setModalVisible(false);
    setEditarId(null);
    resetForm();
  };

  function handleEliminarObra(id) {
    const obra = obras.find((item) => item.id === id);
    Alert.alert(
      'Confirmar eliminación',
      `¿Desea eliminar "${obra?.obra ?? 'esta obra'}" y todos sus datos asociados?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { 
          text: 'Eliminar', 
          style: 'destructive',
          onPress: async () => {
            try {
              await db.withTransactionAsync(async () => {   
                await db.runAsync(`DELETE FROM listadodecantidades WHERE obra_id = ?`, id);
                await db.runAsync(`DELETE FROM preliminares WHERE obra_id = ?`, id); 
                await db.runAsync('UPDATE generales SET obra_activa = NULL');
                await db.runAsync('DELETE FROM obras WHERE id = ?', id);
              });

              if (editarId === id) {
                cancelarFormulario();
              }
              await cargarInicial();
              Alert.alert('Obra eliminada', 'La obra y sus datos asociados se eliminaron correctamente.');
            } catch (error) {
              const detalle = error instanceof Error ? error.message : String(error);
              Alert.alert('Error', `No se pudo eliminar la obra. ${detalle}`);
            }
          }
        }
      ]
    );
  }

  
/*
async function cargarPlantilla(data) {
  try {
    // 1. Cargar el archivo docx desde la carpeta assets
    const asset = Asset.fromModule(require('../assets/listadodecantidades.docx'));
    
    // 2. Descargar/copiar el archivo a la caché local del dispositivo
    await asset.downloadAsync();
    
    // 3. Obtener la ruta local real (file://...)
    const localUri = asset.localUri;
    if (!localUri) {
      throw new Error('No se pudo obtener la ruta local del archivo');
    }

    // 4. Leer el contenido binario del archivo (la plantilla docx es un archivo ZIP)
    const fileInfo = await FileSystem.getInfoAsync(localUri);
    if (!fileInfo.exists) {
      throw new Error('El archivo de plantilla no existe en: ' + localUri);
    }
    const content = await FileSystem.readAsStringAsync(localUri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    if (!content || content.length < 100) {
      throw new Error('La plantilla DOCX está vacía o no se pudo leer correctamente.');
    }

    // 5. Convertir a formato PizZip y pasarlo a docxtemplater
    const zip = new PizZip(new Uint8Array(Buffer.from(content, 'base64')));
    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
    });
    doc.render(data);

    // Generar el nuevo documento en base64
      const outputBase64 = doc.getZip().generate({
        type: 'base64',
        compression: 'DEFLATE',
      });

    return outputBase64; // Devolver el documento generado en base64
  } catch (error) {
    console.error('Error al cargar la plantilla:', error);
  }
}
*/

function cuantitativasDelRenglon(f) {
  const result = [];
  if (Number(f.CDMateriales) > 0) result.push('MATERIALES');
  if (Number(f.CDManoObra) > 0)   result.push('MANO DE OBRA');
  if (Number(f.CDUsoEquipos) > 0) result.push('USO DE EQUIPOS');
  return result;
}


const exportarListado = async (obraIdExportacion, destino) => {
  setExportando(true);
  setExportacionMensaje('');
  setExportacionError('');
  let mensajeFinal = '';
  let errorFinal = '';

  try {
    const obra_id = obraIdExportacion;
    if (obra_id == null) {
      throw new Error('No se pudo identificar la obra para exportar.');
    }

    // ─────────────────────────────────────────────
    // 1. Consultas a la base de datos
    // ─────────────────────────────────────────────
    const obraData = await db.getFirstAsync(`
      SELECT obras.*, clientes.cliente, ps.perfilsalarial
      FROM obras
      LEFT JOIN clientes ON clientes.id = obras.cliente_id
      LEFT JOIN perfilsalarial ps ON ps.IDPerfilSalarial = obras.perfilsalarial_id
      WHERE obras.id = ?
    `, [obra_id]);

    if (!obraData) {
      throw new Error('No se encontró la obra solicitada.');
    }

    const losObjetosdeObra = await db.getAllAsync(`
      SELECT
        listadodecantidades.objetodeobra_id,
        objetosdeobras.objetodeobra,
        SUM(listadodecantidades.precio * listadodecantidades.cantidad) AS subtotal
      FROM listadodecantidades
      INNER JOIN objetosdeobras ON objetosdeobras.id = listadodecantidades.objetodeobra_id
      WHERE listadodecantidades.obra_id = ?
      GROUP BY listadodecantidades.objetodeobra_id
    `, [obra_id]);

    const listadeCantidades = await db.getAllAsync(`
      SELECT
        listadodecantidades.*,
        rvariantes.RVariante,
        subgrupos.IDSubGrupo, subgrupos.SubGrupo,
        grupos.IDGrupo, grupos.Grupo,
        sobregrupos.IDSobreGrupo, sobregrupos.SobreGrupo,
        subetapas.IDSubEtapa, subetapas.SubEtapa,
        recursos.IDRecurso, recursos.Recurso AS suministro_nombre,
        COALESCE(recursos.PrecioPropio, 0) AS suministro_precio_propio
      FROM listadodecantidades
      LEFT JOIN rvariantes ON rvariantes.IDRVariante = listadodecantidades.IDRVariante
      LEFT JOIN subgrupos ON subgrupos.IDSubGrupo = rvariantes.IDSubGrupo
      LEFT JOIN grupos ON grupos.IDGrupo = subgrupos.IDGrupo
      LEFT JOIN sobregrupos ON sobregrupos.IDSobreGrupo = grupos.IDSobreGrupo
      LEFT JOIN subetapas ON subetapas.IDSubEtapa = listadodecantidades.IDSubEtapa
      LEFT JOIN recursos ON recursos.IDRecurso = listadodecantidades.IDRecurso
      WHERE listadodecantidades.obra_id = ?
    `, [obra_id]);

     const misRenglones = await db.getAllAsync(`SELECT DISTINCT IDRVariante
                                                  FROM listadodecantidades
                                                  WHERE obra_id`, [obra_id]);

    const detallesPartida = await db.getAllAsync(
      `SELECT Fila, Importe
       FROM partidaDetalles
       WHERE IDObra = ? AND IDPresupuesto = 1`,
      [obra_id]
    );

    // ─────────────────────────────────────────────
    // 2. Datos de cabecera
    // ─────────────────────────────────────────────
    const fCodigo = obraData.codigo || '';
    const fObra = obraData.obra.toUpperCase() || '';
    const hoy = new Date();
    const fecha1 = `${String(hoy.getDate()).padStart(2, '0')}/${String(hoy.getMonth() + 1).padStart(2, '0')}/${hoy.getFullYear()}`;
   //Perfil
    const data = {
      obra1: fObra,
      obra2: fObra,
      obra_oo_pcxoo: fObra,
      costo: '$ ' + Number(obraData.precio ?? 0).toFixed(4),
      costo_oo_pcxoo: '$ ' + Number(obraData.precio ?? 0).toFixed(4),
      perfil: obraData.PerfilSalarial || 'SIN INCREMENTO DE LA TARIFA SALARIAL VIGENTE',
      perfil2: obraData.PerfilSalarial || 'SIN INCREMENTO DE LA TARIFA SALARIAL VIGENTE',
      perfil_oo_pcxoo: obraData.PerfilSalarial || 'SIN INCREMENTO DE LA TARIFA SALARIAL VIGENTE',
      elaboradopor: obraData.nombreelaborado || '',
      cargoelaboradopor: obraData.cargoelaborado || '',
      aprobadopor: obraData.nombreaprobado || '',
      cargoaprobadopor: obraData.cargoaprobado || '',
      fecha1,
      fechahoy: fecha1,

      f1: '',
      'f1.1': '',
      'f1.2': '',
      f2: '',
      'f2.1': '',
      'f2.2': '',
      f3: '',
      f4: '',
      f5: '$ ' + Number(obraData.precio ?? 0).toFixed(4),
      f6: '',
      f7: '',
      f8: '',
      f9: '',
      f10: '',
      'f10.1': '',
      'f10.2': '',
      'f10.3': '',
      'f10.4': '',
      f11: '',
      f12: '',
      f13: '',
      f14: '',
      f15: '',
      f16: '',
      f17: '',
      f18: '',
      f19: '',

      utilidad: '15.00',
      p100onat: '1.00'

    };

    detallesPartida.forEach(({ Fila, Importe }) => {
      const campo = `f${String(Fila ?? '').trim()}`;
      if (!Object.prototype.hasOwnProperty.call(data, campo)) return;

      const valor = String(Importe ?? '').trim();
      if (!valor || valor.toUpperCase() === 'NULL') {
        data[campo] = '';
        return;
      }

      const importe = Number(valor);
      data[campo] = Number.isFinite(importe)
        ? '$ ' + importe.toFixed(2)
        : valor;
    });

        // ─────────────────────────────────────────────
    // 3. Agrupar datos: Objetos -> Etapas -> Secciones -> Renglones
    // ─────────────────────────────────────────────
    let gastototal = 0;

    const objetosdeObras = losObjetosdeObra.map(objetodeobra => {
      const renglonesFiltrados = listadeCantidades.filter(
        f => String(f.objetodeobra_id) === String(objetodeobra.objetodeobra_id)
      );

      // Agrupar por Etapa
      const etapasMap = new Map();
      renglonesFiltrados.forEach(f => {
        // 1. Clave de Etapa
        const etapaKey = `${f.IDSubEtapa || 'S/E'} ${f.SubEtapa || 'Sin Etapa'}`;
        
        if (!etapasMap.has(etapaKey)) {
          etapasMap.set(etapaKey, {
            etapa: etapaKey,
            seccionesMap: new Map() // Usaremos un Map para agrupar por jerarquía
          });
        }

        // 2. Clave de Sección (Jerarquía)
        const seccionKey = `${f.IDSobreGrupo || ''} ${f.SobreGrupo || ''} | ${f.IDGrupo || ''} ${f.Grupo || ''} | ${f.IDSubGrupo || ''} ${f.SubGrupo || ''}`;
        const etapaObj = etapasMap.get(etapaKey);
        
        if (!etapaObj.seccionesMap.has(seccionKey)) {
          etapaObj.seccionesMap.set(seccionKey, {
            codigo_sc: f.IDSobreGrupo ? String(f.IDSobreGrupo) : '',
            seccion: f.SobreGrupo ?? '',
            codigo_cp: f.IDGrupo ? String(f.IDGrupo) : '',
            capitulo: f.Grupo ?? '',
            codigo_sb: f.IDSubGrupo ? String(f.IDSubGrupo) : '',
            subcapitulo: f.SubGrupo ?? '',
            renglones: [] // Aquí irán los renglones de esta jerarquía
          });
        }

        // 3. Datos del Renglón
        const cantidadRC = Number(f.cantidad ?? 0);
        const precioRC = f.suministro_nombre ? Number(f.precioRecurso ?? 0) : Number(f.precio ?? 0);
        const importeRC = cantidadRC * precioRC;

        etapaObj.seccionesMap.get(seccionKey).renglones.push({
          codigo_rc: f.IDRecurso ? String(f.IDRecurso) : String(f.IDRVariante),
          descripcion_rc: f.suministro_nombre
            ? `${f.suministro_nombre}${Number(f.suministro_precio_propio) === 1 ? ' (SUMINISTRO DE PRECIO PROPIO)' : ''}`
            : f.RVariante ?? '',
          c_rc: cantidadRC.toFixed(4),
          u_rc: f.um ?? '',
          p_rc: '$ ' + precioRC.toFixed(2),
          i_rc: '$ ' + importeRC.toFixed(2),
        });
      });

      gastototal += Number(objetodeobra.subtotal ?? 0);

      // Convertimos los Maps a Arrays para docxtemplater
      const etapasArray = Array.from(etapasMap.values()).map(etapa => ({
        etapa: etapa.etapa,
        secciones: Array.from(etapa.seccionesMap.values())
      }));

      return {
        codigo_oo: objetodeobra.objetodeobra_id,
        descripcion_oo: objetodeobra.objetodeobra,
        c_oo: '1.000',
        u_oo: 'U',
        precio_oo: '$ ' + Number(objetodeobra.subtotal ?? 0).toFixed(2),
        importe_oo: '$ ' + Number(objetodeobra.subtotal ?? 0).toFixed(2),
        etapas: etapasArray
      };
    });

    data.objetosdeobra = objetosdeObras;
    data.gastototal = gastototal.toFixed(2);



    // Aquí va la Programación Cuantitativa por Objetos de Obra
    const CUANTITATIVAS = ["MATERIALES", "MANO DE OBRA", "USO DE EQUIPOS"];

      const num = (v) => {
        const n = Number(v);
        return Number.isFinite(n) ? n : 0;
      };


        // Es nuevo desde aquí ax6
      const desgloseRenglones = await db.getAllAsync(`
        SELECT
          crv.IDRVariante,
          crv.IDRecurso,
          crv.Tipo,
          crv.Norma AS coef_cantidad,

          r.Tipo         AS tipo_recurso,
          r.Recurso      AS recurso_nombre,
          r.um           AS recurso_um,
          r.precio       AS recurso_precio
        FROM crvariantes crv
        LEFT JOIN recursos r ON r.IDRecurso = crv.IDRecurso
        WHERE crv.IDRVariante IN (
          SELECT DISTINCT IDRVariante
          FROM listadodecantidades
          WHERE obra_id = ?
        )
      `, [obra_id]);

      async function desgloseRecursos (IDRVariante) {
        return await db.getAllAsync(`
          SELECT            
            cr.IDRecurso,          
            cr.Norma AS coef_cantidad,
            r.Tipo         AS tipo_recurso,
            r.Recurso      AS recurso_nombre,
            r.um           AS recurso_um,
            r.precio       AS recurso_precio            
          FROM crecursos cr
            LEFT JOIN recursos r ON r.IDRecurso = cr.IDRecurso
          WHERE cr.IDRecursoNorma IN (
            SELECT crv.IDRecurso
            FROM crvariantes crv
            WHERE crv.IDRVariante  = ?         
        )
        `, [IDRVariante]);
      }

      /**const desgloseRecursos = await db.getAllAsync(`
        SELECT
          cr.IDRVariante,
          cr.IDRecurso,
          cr.Tipo,
          cr.Norma AS coef_cantidad,

          r.Tipo         AS tipo_recurso,
          r.Recurso      AS recurso_nombre,
          r.um           AS recurso_um,
          r.precio       AS recurso_precio
        FROM crvariantes cr
        LEFT JOIN recursos r ON r.IDRecurso = cr.IDRecurso
        WHERE cr.IDRVariante IN (
          SELECT DISTINCT IDRVariante
          FROM listadodecantidades
          WHERE obra_id = ?
        )
      `, [obra_id]); */
      function cuantitativaDesdeTipo(tipo) {
        const t = String(tipo ?? '').trim().toUpperCase();
        // Por siglas
        if (t === 'MAT') return 'MATERIALES';
        if (t === 'TMO') return 'MANO DE OBRA';
        if (t === 'CUE') return 'USO DE EQUIPOS';
        // Por IDTipoRecurso (por si viene numérico o como string)
        if (t === '1') return 'MATERIALES';
        if (t === '2') return 'MANO DE OBRA';
        if (t === '3') return 'USO DE EQUIPOS';
        // Los suministros compuestos (S/J) requieren un desglose adicional.
        return null;
      }

      const desglosePorVariante = new Map();
      for (const recurso of desgloseRenglones) {
        console.log('El Recurso: ', recurso);
        const key = String(recurso.IDRVariante);
        if (!desglosePorVariante.has(key)) desglosePorVariante.set(key, []);
        desglosePorVariante.get(key).push(recurso);

        //hallar aquí el desgloce de recursos para ese renglón
        for (const suministro of desgloseRecursos(recurso.IDRVariante)) {
          console.log('El Suministro: ', suministro);          
          desglosePorVariante.get(key).push(suministro);
        }
      }

      

      console.log('desglosePorVariante', desglosePorVariante);

      const objetosdeObras_pcxoo = losObjetosdeObra.map(objetodeobra => {
        const renglonesFiltrados = listadeCantidades.filter(
          f => String(f.objetodeobra_id) === String(objetodeobra.objetodeobra_id)
        );

        // Map: cuantitativa -> { cuantitativa, renglones_pcxoo: [] }
        const cuantitativasMap = new Map();
        const gruposPorCuantitativa = new Map();
        for (const c of CUANTITATIVAS) {
          cuantitativasMap.set(c, { cuantitativa: c, renglones_pcxoo: [] });
          gruposPorCuantitativa.set(c, new Map());
        }

        for (const f of renglonesFiltrados) {
          console.log('renglon Filtrado', f);
          const cantidadRenglon = num(f.cantidad);
          if (cantidadRenglon <= 0) continue;

          const varianteKey = String(f.IDRVariante ?? '');
          //const varianteKey = String(f.IDRecurso ?? '');
          const recursosDeVariante = desglosePorVariante.get(varianteKey) ?? [];

          for (const r of recursosDeVariante) {
            const cuantitativa =
              cuantitativaDesdeTipo(r.tipo_recurso) ??
              cuantitativaDesdeTipo(r.Tipo);
            if (!cuantitativa) continue;

            const coef = num(r.coef_cantidad);
            if (coef <= 0) continue;

            const cantidadRecurso = cantidadRenglon * coef;
            const precioRecurso = num(r.recurso_precio);
            const importeRecurso = cantidadRecurso * precioRecurso;
            const codigo = String(r.IDRecurso ?? '');
            const clave = JSON.stringify([codigo, precioRecurso]);
            const grupos = gruposPorCuantitativa.get(cuantitativa);
            const renglonAgrupado = grupos.get(clave);

            if (renglonAgrupado) {
              renglonAgrupado.cantidad += cantidadRecurso;
              renglonAgrupado.importe += importeRecurso;
            } else {
              grupos.set(clave, {
                cod_pcxoo: codigo,
                d_pcxoo: r.recurso_nombre ?? '',
                cantidad: cantidadRecurso,
                u_pcxoo: r.recurso_um ?? '',
                precio: precioRecurso,
                importe: importeRecurso,
              });
            }
          }
        }

        gastototal += num(objetodeobra.subtotal);

        const cuantitativas_pcxoo = Array.from(cuantitativasMap.values())
          .map(cuantitativa => ({
            cuantitativa: cuantitativa.cuantitativa,
            renglones_pcxoo: Array.from(
              gruposPorCuantitativa.get(cuantitativa.cuantitativa).values()
            ).map(renglon => ({
              cod_pcxoo: renglon.cod_pcxoo,
              d_pcxoo: renglon.d_pcxoo,
              c_pcxoo: renglon.cantidad.toFixed(4),
              u_pcxoo: renglon.u_pcxoo,
              p_pcxoo: '$ ' + renglon.precio.toFixed(2),
              i_pcxoo: '$ ' + renglon.importe.toFixed(2),
            })),
          }))
          .filter(cuantitativa => cuantitativa.renglones_pcxoo.length > 0);
        console.log(cuantitativas_pcxoo);
        return {
          descripcion_oo_pcxoo: objetodeobra.objetodeobra,
          cuantitativas_pcxoo,
        };
      });
     data.objetosdeobra_pcxoo =  objetosdeObras_pcxoo;
    // Hasta aquí la Programación Cuantitativa por Objetos de Obra
    
   // console.log(JSON.stringify(objetosdeObras_pcxoo, null, 2));
     // console.log(objetosdeObras_pcxoo);
    // ─────────────────────────────────────────────
    // 4. Generar el documento
    // ─────────────────────────────────────────────
    const asset = Asset.fromModule(require('../assets/listadodecantidades.docx'));
    await asset.downloadAsync();
    
    const localUri = asset.localUri;
    if (!localUri) {
      throw new Error('No se pudo obtener la ruta local de la plantilla.');
    }

    const fileInfo = await FileSystem.getInfoAsync(localUri);
    if (!fileInfo.exists) {
      throw new Error('El archivo de plantilla no existe en: ' + localUri);
    }

    const content = await FileSystem.readAsStringAsync(localUri, {
      encoding: FileSystem.EncodingType.Base64,
    });

    if (!content || content.length < 100) {
      throw new Error('La plantilla DOCX está vacía o no se pudo leer.');
    }

    const zip = new PizZip(new Uint8Array(Buffer.from(content, 'base64')));
    const doc = new Docxtemplater(zip, {
      paragraphLoop: true,
      linebreaks: true,
    });

    //doc.setData({ objetosdeobra_pcxoo: objetosdeObras_pcxoo });
    doc.render(data);

    const contenido = doc.getZip().generate({
      type: 'base64',
      compression: 'DEFLATE',
    });

    // ─────────────────────────────────────────────
    // 5. Guardar o compartir
    // ─────────────────────────────────────────────
    const fileName = `obra_${fCodigo || fObra || 'sin_codigo'}.docx`;
    const tipoArchivo = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

    if (destino === 'guardar' && Platform.OS === 'android') {          
      const permiso = await FileSystem.StorageAccessFramework.requestDirectoryPermissionsAsync();

      if (!permiso.granted) {
        errorFinal = 'No se seleccionó una carpeta para guardar el archivo.';
        return;
      }

      const uri = await FileSystem.StorageAccessFramework.createFileAsync(
        permiso.directoryUri,
        fileName,
        tipoArchivo
      );

      await FileSystem.writeAsStringAsync(uri, contenido, {
        encoding: FileSystem.EncodingType.Base64,
      });
      
      mensajeFinal = 'El documento se guardó satisfactoriamente.';
      return;
    }

    // Compartir
    const directorioCache = FileSystem.cacheDirectory;
    if (!directorioCache) {
      throw new Error('No está disponible la carpeta temporal.');
    }

    const uri = `${directorioCache}${fileName}`;

    await FileSystem.writeAsStringAsync(uri, contenido, {
      encoding: FileSystem.EncodingType.Base64,
    });

    if (!(await Sharing.isAvailableAsync())) {
      throw new Error('No hay una aplicación disponible para compartir.');
    }

    await Sharing.shareAsync(uri, {
      mimeType: tipoArchivo,
      dialogTitle: destino === 'guardar' ? 'Guardar documento' : 'Enviar listado',
      UTI: 'org.openxmlformats.wordprocessingml.document',
    });

    mensajeFinal =
      destino === 'guardar'
        ? 'Se abrió el selector para guardar el documento.'
        : 'Se abrió el menú para compartir el archivo.';

  } catch (error) {
    const detalle = error instanceof Error ? error.message : String(error);
    errorFinal = `No se pudo generar el documento. ${detalle}`;
  } finally {
    setExportando(false);
    if (errorFinal) {
      Alert.alert('Error', errorFinal);
    } else if (mensajeFinal) {
      Alert.alert('Éxito', mensajeFinal);
    }
  }
};

  async function handleSaveObra(obra) {
    //esto creo que ya no va
    //probando
    if (!obra || !obra.id) {
      Alert.alert('Error', 'Obra no válida');
      return;
    }
    try {
      // Actualizar los datos de la obra en la base de datos
      await db.runAsync(
        `UPDATE obras SET
           codigo = ?, obra = ?, cliente_id = ?, observaciones = ?, autor = ?,
           p100utilidades = ?, p100impuestos = ?, p100vacaciones = ?, p100contribuciones = ?,
           p100gastos = ?, p100impuestosft = ?, p100osde = ?, perfilsalarial_id = ?
         WHERE id = ?`,
        obra.codigo,
        obra.obra,
        obra.cliente_id,
        obra.observaciones,
        obra.autor,
        obra.p100utilidades,
        obra.p100impuestos,
        obra.p100vacaciones,
        obra.p100contribuciones,
        obra.p100gastos,
        obra.p100impuestosft,
        obra.p100osde,
        obra.perfilsalarial_id,
        obra.id
      );

      // Exportar los datos actualizados
      const { fileName, data } = await getObraDataExport(obra.id);
      const encryptedData = encryptData(data);

      const cacheDir = FileSystem.cacheDirectory;
      if (!cacheDir) throw new Error('cacheDirectory es undefined');
      if (!fileName) throw new Error('fileName es undefined o vacío');

      const uri = cacheDir + fileName;
      await FileSystem.writeAsStringAsync(uri, encryptedData, {
        encoding: FileSystem.EncodingType.UTF8
      });

      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/json',
          dialogTitle: 'Compartir obra',
          UTI: 'public.json'
        });
      } else {
        Alert.alert('Archivo Generado', `Ruta: ${uri}`);
      }
    } catch (error) {
      console.error('DEBUG: handleSaveObra - Error:', error.message);
      Alert.alert('Error', 'No se pudo guardar la obra.');
    }
  }

  // Función para encriptar datos (inversa de decryptData)
  const encryptData = (plainText) => {
    const FIXED_KEY = '5f0673dbf7480734aaa6eab6d78da9a7c339e829e7cdc7099255f9653374f0ce';
    const FIXED_IV  = 'dd3d1e591e3504c62ac9695a69bf4169';

    const encrypted = CryptoJS.AES.encrypt(
      plainText,
      CryptoJS.enc.Hex.parse(FIXED_KEY),
      { iv: CryptoJS.enc.Hex.parse(FIXED_IV),
        mode: CryptoJS.mode.CBC,
        padding: CryptoJS.pad.Pkcs7 }
    );

    return encrypted.toString();
  };


  
  
 

  const exportarCantidadesObra = async (obra) => {
    setExportando(true);
    setExportacionMensaje('');
    setExportacionError('');

    try {
      const asignados = await obtenerRenglonesAsignados(db, obra.id);
      if (!asignados || asignados.length === 0) {
        setExportacionError(`La obra "${obra.obra}" no tiene renglones asignados para exportar.`);
        setExportando(false);
        return;
      }

      const datos = [
        [
          'Objeto de obra',
          'Etapa',
          'Código RC',
          'Suministro',
          'Descripción',
          'Cantidad',
          'Unidad Medida',
          'Precio',
          'CM',
          'Importe Total',
        ],
      ];

      let totalObra = 0;

      for (const renglon of asignados) {
        const cantidad = Number(renglon.cantidad) || 0;
        const precio = Number(renglon.precio) || 0;
        const importe = cantidad * precio;
        totalObra += importe;
        datos.push([
          renglon.objetodeobra || '',
          renglon.IDSubEtapa || '',
          renglon.IDRVariante || '',
          `${renglon.suministro_nombre || ''}${Number(renglon.suministro_precio_propio) === 1 ? ' (SUMINISTRO DE PRECIO PROPIO)' : ''}`,
          renglon.RVariante || '',
          cantidad,
          renglon.suministro_unidad || renglon.umedicion || '',
          precio,
          '1',
          importe,
        ]);
      }

      

      const escaparXml = (valor) => String(valor).replace(/[<>&'"]/g, (caracter) => ({
        '<': '&lt;',
        '>': '&gt;',
        '&': '&amp;',
        "'": '&apos;',
        '"': '&quot;',
      })[caracter]);
      const filasXml = datos.map((fila, indiceFila) => {
        const celdasXml = fila.map((valor, indiceColumna) => {
          const referencia = `${String.fromCharCode(65 + indiceColumna)}${indiceFila + 1}`;
          if (typeof valor === 'number' && Number.isFinite(valor)) {
            return `<c r="${referencia}"><v>${valor}</v></c>`;
          }
          return `<c r="${referencia}" t="inlineStr"><is><t xml:space="preserve">${escaparXml(valor ?? '')}</t></is></c>`;
        }).join('');
        return `<row r="${indiceFila + 1}">${celdasXml}</row>`;
      }).join('');

      const zip = new PizZip();
      zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        + '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
        + '<Default Extension="xml" ContentType="application/xml"/>'
        + '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        + '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
        + '</Types>');
      zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>'
        + '</Relationships>');
      zip.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">'
        + '<sheets><sheet name="Cantidades de obra" sheetId="1" r:id="rId1"/></sheets>'
        + '</workbook>');
      zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
        + '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>'
        + '</Relationships>');
      zip.file('xl/worksheets/sheet1.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        + '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        + `<sheetData>${filasXml}</sheetData></worksheet>`);
      const contenido = zip.generate({ type: 'base64', compression: 'DEFLATE' });
      const fecha = new Date().toISOString().slice(0, 10);
      const nombreArchivo = `Cantidades_${(obra.codigo || 'obra').replace(/[^a-zA-Z0-9]/g, '_')}_${fecha}.xlsx`;
      const tipoArchivo = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

      const directorioCache = FileSystem.cacheDirectory;
      if (!directorioCache) {
        throw new Error('No está disponible la carpeta temporal para crear el archivo.');
      }
      const uri = `${directorioCache}${nombreArchivo}`;
      await FileSystem.writeAsStringAsync(uri, contenido, {
        encoding: FileSystem.EncodingType.Base64,
      });

      if (!(await Sharing.isAvailableAsync())) {
        throw new Error('No hay una aplicación disponible para compartir o guardar el archivo.');
      }
      await Sharing.shareAsync(uri, {
        mimeType: tipoArchivo,
        dialogTitle: `Exportar cantidades de ${obra.obra}`,
        UTI: 'org.openxmlformats.spreadsheetml.sheet',
      });
      setExportacionMensaje(`Se abrió el menú para compartir el Excel de ${obra.obra}.`);
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      setExportacionError(`No se pudo generar el Excel. ${detalle}`);
    } finally {
      setExportando(false);
    }
  };

  const handleDuplicarObra = async(obra, nuevoCodigo, nuevoObra) => {
    try {
        const obra_id = obra.id;
        // Obtener la obra original
        const originalObra = await db.getFirstAsync('SELECT * FROM obras WHERE id = ?', [obra_id]);
        if (!originalObra) throw new Error('Obra no encontrada');
        if (!originalObra) {
            throw new Error('Obra no encontrada');
        }

        // Crear una nueva obra duplicada
        const params = [
          nuevoCodigo || '',
          nuevoObra || '',
          originalObra.elaboradopor_id || null,
          originalObra.aprobadopor_id || null,
          originalObra.identidad || 'obra',
          originalObra.p100utilidades || 0,
          originalObra.p100impuestos || 0,
          originalObra.p100vacaciones || 0,
          originalObra.p100contribuciones || 0,
          originalObra.p100gastos || 0,
          originalObra.p100impuestosft || 0,
          originalObra.precio || 0,
          originalObra.actividadtipo_id || null,
          originalObra.user_id || 1
        ];
        let newObra;
        let newObra_id;
        await db.withTransactionAsync(async () => {
          newObra = await db.runAsync(`
                  INSERT INTO obras
                  (codigo, obra, elaboradopor_id, aprobadopor_id, identidad, p100utilidades, p100impuestos, p100vacaciones, p100contribuciones, p100gastos, p100impuestosft, precio, actividadtipo_id, user_id)
                  VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,?)
                  `, params);
          newObra_id = newObra.lastInsertRowId;
          await insertarDetallesPartidaPlantilla(db, newObra_id);
        });
        // Duplicar las partidas
        const obrapartidas = await db.getAllAsync('SELECT * FROM obrapartidas WHERE obra_id = ?', [obra_id]);
        for (const partida of obrapartidas) {
           await db.runAsync('INSERT INTO obrapartidas (obra_id, plantilla_id, importe, salarios, desglosarsalarios, aplicarcoeficiente, coeficiente, coeficienteaplicado) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [newObra_id, partida.plantilla_id, partida.importe, partida.salarios, partida.desglosarsalarios, partida.aplicarcoeficiente, partida.coeficiente, partida.coeficienteaplicado]);
        }

        // Duplicar las subpartidas
        const obrasubpartidas = await db.getAllAsync('SELECT * FROM obrasubpartidas WHERE obra_id = ?', [obra_id]);
        for (const subpartida of obrasubpartidas) {
            await db.runAsync('INSERT INTO obrasubpartidas (obra_id, plantilla_id, costobase, importe, salarios, coeficiente, observaciones) VALUES (?, ?, ?, ?, ?, ?, ?)', [newObra_id, subpartida.plantilla_id, subpartida.costobase, subpartida.importe, subpartida.salarios, subpartida.coeficiente, subpartida.observaciones]);
        }
        // Duplicar los recursos humanos
        const obrarhumanos = await db.getAllAsync('SELECT * FROM obrarhumanos WHERE obra_id = ?', [obra_id]);
        for (const humano of obrarhumanos) {
            await db.runAsync('INSERT INTO obrarhumanos (obra_id, actividad_id, idlistado, item, cantidad, cargo_id, pagosadicionales, tiempo, salariodevengado, vacaciones, contribuciones, gastos, impuestos, costo, descripcion) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [newObra_id, humano.actividad_id, humano.idlistado, humano.item, humano.cantidad, humano.cargo_id, humano.pagosadicionales, humano.tiempo, humano.salariodevengado, humano.vacaciones, humano.contribuciones, humano.gastos, humano.impuestos, humano.costo, humano.descripcion]);
        }       
        // Duplicar los equipos
        const obraequipos = await db.getAllAsync('SELECT * FROM obraequipos WHERE obra_id = ?', [obra_id]);        
        const fequipos = [];
        for (const equipo of obraequipos) {
          const oldObraId = obra.id;
          const laObraEquipo = await db.runAsync('INSERT INTO obraequipos (obra_id, item, equipo_id, umedida_id, cantidad, costo, mantenimiento, cantidadhe, depreciacion, descripcion) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [newObra_id, equipo.item, equipo.equipo_id, equipo.umedida_id, equipo.cantidad, equipo.costo, equipo.mantenimiento, equipo.cantidadhe, equipo.depreciacion, equipo.descripcion]);
          const newObraId = laObraEquipo.lastInsertRowId;
          fequipos.push([oldObraId, newObraId]);
        }
        // Duplicar los insumos
        const obrainsumos = await db.getAllAsync('SELECT * FROM obrainsumos WHERE obra_id = ?', [obra_id]);
        for (const insumo of obrainsumos) {
          const equipoDupla = fequipos.find(dupla => dupla[0] === insumo.equipo_id);
          if (equipoDupla) {
              insumo.hook_id = `[${equipoDupla[1]}]`; // Actualizar con el nuevo ID
          }

          await db.runAsync('INSERT INTO obrainsumos (obra_id, item, insumo_id, cantidad, costo, precio, descripcion, hook_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [newObra_id, insumo.item, insumo.insumo_id, insumo.cantidad, insumo.costo, insumo.precio, insumo.descripcion, insumo.hook_id]);
        }
        await cargarInicial();
        return newObra; // Retornar la nueva obra creada
    } catch (error) {
        const detalle = error instanceof Error ? error.message : String(error);
        Alert.alert('Error', `No se pudo duplicar la obra. ${detalle}`);
        return null;
    }
  };

  const decryptData = async (b64Cipher) => {

    const FIXED_KEY = '5f0673dbf7480734aaa6eab6d78da9a7c339e829e7cdc7099255f9653374f0ce';
    const FIXED_IV  = 'dd3d1e591e3504c62ac9695a69bf4169';

    // 1. limpieza del base64 (por si hay saltos de línea)
    
      // 1. Quita TODO lo que no sea Base64
      const clean = b64Cipher
        .replace(/[^A-Za-z0-9+/=]/g, '') // elimina saltos, espacios, ++, etc.
        .replace(/=+$/, '');             // opcional: quita padding extra

      // 2. Descifrar
      const decryptedWA = CryptoJS.AES.decrypt(
        clean,
        CryptoJS.enc.Hex.parse(FIXED_KEY),
        { iv: CryptoJS.enc.Hex.parse(FIXED_IV),
          mode: CryptoJS.mode.CBC,
          padding: CryptoJS.pad.Pkcs7 }
      );

      // 3. Obtener el Base64 interno
      const innerB64 = decryptedWA.toString(CryptoJS.enc.Utf8);
      // 4. Devolver el Base64 limpio (lo conviertes a Buffer/Uint8Array después)
      return innerB64;   
  };
  
  async function seleccionarArchivo() {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: '*/*', // o puedes especificar mime si aplica, pero .fik es personalizado
        copyToCacheDirectory: true,
      });   

      if (res.canceled || !res.assets?.length) return;
      const archivo = res.assets[0];
      const uriArchivo = archivo.uri;                           
      // Leer contenido del archivo
      const contenido = await FileSystem.readAsStringAsync(uriArchivo);
      // Aquí procesas el contenido según tu necesidad
      const decryptedData = await decryptData(contenido);
      await addObraDataImport(decryptedData);
    
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      Alert.alert('Error', `No se pudo importar la obra. ${detalle}`);
    }
  }
  
    //Importar Obra de Costos
  /* ---------- helpers promisificados ---------- */
  const executeSql = (sql, params = []) => db.runAsync(sql, params);
  const getRow     = (sql, params = []) => db.getFirstAsync(sql, params);
  const getAll     = (sql, params = []) => db.allAsync(sql, params);
  
  /* ---------- función principal ---------- */
  const addObraDataImport = async (data) => {
    const userId = 1;               // <-- pon el id real
    let obraId = 0;
    let miCliente_id = null;
  
    const frhumanos    = [];
    const fequipos     = [];
    const finsumos     = [];
    const fcargos      = [];
    const fcronogramas = [];
    const laObraEquipos = [];
  
    /* 1. parsear JSON */
    let products;
    try { products = JSON.parse(data); } catch (e) {
      throw new Error('Error al decodificar JSON: ' + e.message);
    }
    if (!Array.isArray(products)) throw new Error('Se esperaba un array');

    const nombresTablasAnteriores = {
      servicios: 'obras',
      serviciopartidas: 'obrapartidas',
      serviciosubpartidas: 'obrasubpartidas',
      serviciorhumanos: 'obrarhumanos',
      servicioequipos: 'obraequipos',
      servicioinsumos: 'obrainsumos',
    };
    const nombresColumnasAnteriores = {
      servicio: 'obra',
      servicio_id: 'obra_id',
      servicio_activo: 'obra_activa',
      serviciorhumano_id: 'obrarhumano_id',
    };
    const normalizarFilaAnterior = (fila) => {
      if (!fila || typeof fila !== 'object' || Array.isArray(fila)) return fila;
      return Object.fromEntries(
        Object.entries(fila).map(([nombre, valor]) => [
          nombresColumnasAnteriores[nombre] ?? nombre,
          nombre === 'identidad' && valor === 'servicio' ? 'obra' : valor,
        ])
      );
    };
    products = products.map((producto) => {
      if (producto?.type !== 'table') return producto;
      const datos = Array.isArray(producto.data)
        ? producto.data.map(normalizarFilaAnterior)
        : normalizarFilaAnterior(producto.data);
      return {
        ...producto,
        name: nombresTablasAnteriores[producto.name] ?? producto.name,
        data: datos,
      };
    });
  
    /* ---------- 1er ciclo ---------- */
    for (const p of products) {
      if (p.type !== 'table') continue;
  
      if (p.name === 'obras') {
        const obra = { ...p.data, user_id: userId };
        delete obra.id;
        const keys = Object.keys(obra).join(',');
        const qs   = '?,'.repeat(Object.keys(obra).length).slice(0, -1);
        await db.withTransactionAsync(async () => {
          const result = await executeSql(
            `INSERT INTO obras (${keys}) VALUES (${qs})`,
            Object.values(obra)
          );
          obraId = result.lastInsertRowId;
          await insertarDetallesPartidaPlantilla(db, obraId);
        });
        continue;
      }
  
      if (p.name === 'actividades') {
        for (const row of p.data) {
          const oldId = row.id;
          const exist = await getRow(
            'SELECT id FROM actividades WHERE objetodeobra=? AND unidades=? AND um=?',
            [row.objetodeobra, row.unidades, row.um]
          );
          delete row.id; delete row.user_id; delete row.created_at; delete row.updated_at; delete row.obra_id;
          const keys = Object.keys(row).join(',');
          const qs = '?,'.repeat(Object.keys(row).length).slice(0, -1);
          const newId = exist
            ? exist.id
            : await executeSql(
                `INSERT INTO actividades (${keys}) VALUES (${qs})`,
                Object.values(row)
              ).then(res => res.lastInsertRowId);
          frhumanos.push([oldId, newId]);
        }
        continue;
      }
  
      if (p.name === 'equipos') {
        for (const row of p.data) {
          const oldId = row.id;
          const exist = await getRow(
            'SELECT id FROM equipos WHERE equipo=? AND equipotipo_id=?',
            [row.equipo, row.equipotipo_id]
          );
          delete row.id; delete row.user_id; delete row.created_at; delete row.updated_at;
          const keys = Object.keys(row).join(','); const qs = '?,'.repeat(Object.keys(row).length).slice(0, -1);
          const newId = exist
            ? exist.id
            : await executeSql(
                `INSERT INTO equipos (${keys}) VALUES (${qs})`,
                Object.values(row)
              ).then(res => res.lastInsertRowId);
          fequipos.push([oldId, newId]);
        }
        continue;
      }
  
      if (p.name === 'insumos') {
        for (const row of p.data) {
          const oldId = row.id;
          const exist = await getRow(
            'SELECT id FROM insumos WHERE insumo=? AND um=?',
            [row.insumo, row.um]
          );
          delete row.id; delete row.user_id; delete row.created_at; delete row.updated_at;
          const keys = Object.keys(row).join(','); const qs = '?,'.repeat(Object.keys(row).length).slice(0, -1);
          const newId = exist
            ? exist.id
            : await executeSql(
                `INSERT INTO insumos (${keys}) VALUES (${qs})`,
                Object.values(row)
              ).then(res => res.lastInsertRowId);
          finsumos.push([oldId, newId]);
        }
        continue;
      }
  
      if (p.name === 'cargos') {
        for (const row of p.data) {
          const oldId = row.id;
          const exist = await getRow(
            `SELECT id FROM cargos
             WHERE cargo=? AND catocupacional_id=? AND grupoescala=?
               AND salarioescala=? AND tarifahoraria=?`,
            [row.cargo, row.catocupacional_id, row.grupoescala, row.salarioescala, row.tarifahoraria]
          );
          delete row.id; delete row.user_id; delete row.created_at; delete row.updated_at;
          const keys = Object.keys(row).join(','); const qs = '?,'.repeat(Object.keys(row).length).slice(0, -1);
          const newId = exist
            ? exist.id
            : await executeSql(
                `INSERT INTO cargos (${keys}) VALUES (${qs})`,
                Object.values(row)
              ).then(res => res.lastInsertRowId);
          fcargos.push([oldId, newId]);
        }
      }
    }
  
    /* ---------- 2do ciclo ---------- */
    for (const p of products) {
      if (p.type !== 'table') continue;
  
      if (p.name === 'obrapartidas') {
        for (const row of p.data) {
          delete row.id;
          const keys = Object.keys(row).join(','); const qs = '?,'.repeat(Object.keys(row).length).slice(0, -1);
          await executeSql(
            `INSERT INTO obrapartidas (${keys}) VALUES (${qs})`,
            Object.values({ ...row, obra_id: obraId })
          );
        }
        continue;
      }
  
      if (p.name === 'obrasubpartidas') {
        for (const row of p.data) {
          delete row.id;
          const keys = Object.keys(row).join(','); const qs = '?,'.repeat(Object.keys(row).length).slice(0, -1);
          await executeSql(
            `INSERT INTO obrasubpartidas (${keys}) VALUES (${qs})`,
            Object.values({ ...row, obra_id: obraId })
          );
        }
        continue;
      }
  
      if (p.name === 'obrarhumanos') {
        for (const row of p.data) {
          const oldId = row.id;
          delete row.id; delete row.created_at; delete row.updated_at;
          const actDupla = frhumanos.find(d => d[0] === row.actividad_id);
          const cargoDupla = fcargos.find(d => d[0] === row.cargo_id);
          if (actDupla)   row.actividad_id   = actDupla[1];
          if (cargoDupla) row.cargo_id       = cargoDupla[1];
          const keys = Object.keys(row).join(','); const qs = '?,'.repeat(Object.keys(row).length).slice(0, -1);
          const newId = await executeSql(
            `INSERT INTO obrarhumanos (${keys}) VALUES (${qs})`,
            Object.values({ ...row, obra_id: obraId })
          ).then(res => res.lastInsertRowId);
          fcronogramas.push([oldId, newId]);
        }
        continue;
      }
  
      if (p.name === 'obraequipos') {
        for (const row of p.data) {
          const oldId = row.id;
          delete row.id; delete row.created_at; delete row.updated_at;
          const eqDupla = fequipos.find(d => d[0] === row.equipo_id);
          if (eqDupla) row.equipo_id = eqDupla[1];
          const keys = Object.keys(row).join(','); const qs = '?,'.repeat(Object.keys(row).length).slice(0, -1);
          const newId = await executeSql(
            `INSERT INTO obraequipos (${keys}) VALUES (${qs})`,
            Object.values({ ...row, obra_id: obraId })
          ).then(res => res.lastInsertRowId);
          laObraEquipos.push([oldId, newId]);
        }
      }
    }
  
    /* ---------- 3er ciclo ---------- */
    for (const p of products) {
      if (p.type !== 'table') continue;
  
      if (p.name === 'obrainsumos') {
        for (const row of p.data) {
          delete row.id; delete row.created_at; delete row.updated_at;
          const insDupla = finsumos.find(d => d[0] === row.insumo_id);
          if (insDupla) row.insumo_id = insDupla[1];
          if (row.hook_id) {
            const m = row.hook_id.match(/\[(\d+)\]/);
            if (m) {
              const oldHook = Number(m[1]);
              const eq2 = laObraEquipos.find(d => d[0] === oldHook);
              if (eq2) row.hook_id = `[${eq2[1]}]`;
            }
          }
          const keys = Object.keys(row).join(','); const qs = '?,'.repeat(Object.keys(row).length).slice(0, -1);
          await executeSql(
            `INSERT INTO obrainsumos (${keys}) VALUES (${qs})`,
            Object.values({ ...row, obra_id: obraId })
          );
        }
        continue;
      }
  
      if (p.name === 'insumosxequipos') {
        for (const row of p.data) {
          delete row.id; delete row.created_at; delete row.updated_at;
          const insDupla = finsumos.find(d => d[0] == row.insumo_id);
          const eqDupla  = fequipos.find(d  => d[0] == row.equipo_id);
          if (insDupla) row.insumo_id = insDupla[1];
          if (eqDupla)  row.equipo_id  = eqDupla[1];
          const exists = await getRow(
            `SELECT id FROM insumosxequipos
             WHERE equipo_id=? AND insumo_id=? AND indiceconsumo=?
               AND precio=? AND um=? AND umconsumo=?`,
            [row.equipo_id, row.insumo_id, row.indiceconsumo, row.precio, row.um, row.umconsumo]
          );
          if (exists) continue;
          const keys = Object.keys(row).join(','); const qs = '?,'.repeat(Object.keys(row).length).slice(0, -1);
          await executeSql(
            `INSERT INTO insumosxequipos (${keys}) VALUES (${qs})`,
            Object.values(row)
          );
        }
        continue;
      }
  
      if (p.name === 'cronogramas') {
        for (const row of p.data) {
          delete row.id; delete row.created_at; delete row.updated_at;
          const rhDupla = fcronogramas.find(d => d[0] === row.obrarhumano_id);
          const depDupla = fcronogramas.find(d => d[0] === row.dependencia_id);
          if (rhDupla) row.obrarhumano_id = rhDupla[1];
          if (depDupla) row.dependencia_id = depDupla[1];
          const keys = Object.keys(row).join(','); const qs = '?,'.repeat(Object.keys(row).length).slice(0, -1);
          await executeSql(
            `INSERT INTO cronogramas (${keys}) VALUES (${qs})`,
            Object.values(row)
          );
        }
        continue;
      }
  
      if (p.name === 'cliente') {
        const cli = { ...p.data };
        const oldId = cli.id;
        delete cli.id; delete cli.user_id; delete cli.created_at; delete cli.updated_at;
        const exists = await getRow('SELECT id FROM clientes WHERE reeup=?', [cli.reeup]);
        if (!exists) {
          const keys = Object.keys(cli).join(','); const qs = '?,'.repeat(Object.keys(cli).length).slice(0, -1);
          miCliente_id = await executeSql(
            `INSERT INTO clientes (${keys}) VALUES (${qs})`,
            Object.values(cli)
          ).then(res => res.lastInsertRowId);
        } else {
          miCliente_id = exists.id;
        }
        await executeSql('UPDATE obras SET cliente_id=? WHERE id=?', [miCliente_id, obraId]);
      }
    }
  };
  
  const getObraDataExport = async (obra_id) => {     
      try {
          // Consultar la obra
          const obra = await db.getFirstAsync('SELECT * FROM obras WHERE id = ?', [obra_id]);
          if (!obra) throw new Error('Obra no encontrada');
          // Consultar las partidas
          const obrapartidas = await db.getAllAsync('SELECT * FROM obrapartidas WHERE obra_id = ? ORDER BY plantilla_id', [obra_id]);
          // Consultar las subpartidas
          const obrasubpartidas = await db.getAllAsync('SELECT * FROM obrasubpartidas WHERE obra_id = ? ORDER BY plantilla_id', [obra_id]);
          // Consultar los recursos humanos
          const obrarhumanos = await db.getAllAsync('SELECT * FROM obrarhumanos WHERE obra_id = ? ORDER BY item', [obra_id]);
          // Consultar los equipos
          const obraequipos = await db.getAllAsync('SELECT * FROM obraequipos WHERE obra_id = ? ORDER BY item', [obra_id]);
          // Consultar los insumosxequipos (filtrado por equipos de la obra)
          const insumosxequipos = await db.getAllAsync('SELECT insumosxequipos.* FROM insumosxequipos INNER JOIN obraequipos ON obraequipos.equipo_id = insumosxequipos.equipo_id WHERE obraequipos.obra_id = ?', [obra_id]);
          // Consultar los insumos
          const obrainsumos = await db.getAllAsync('SELECT * FROM obrainsumos WHERE obra_id = ? ORDER BY item', [obra_id]);
          // Consultar las Actividades involucradas
          const actividades = await db.getAllAsync('SELECT actividades.* FROM actividades INNER JOIN obrarhumanos ON obrarhumanos.actividad_id = actividades.id WHERE obrarhumanos.obra_id = ?', [obra_id]);
          // Consultar los Equipos involucrados
          const equipos = await db.getAllAsync('SELECT equipos.* FROM equipos INNER JOIN obraequipos ON obraequipos.equipo_id = equipos.id WHERE obraequipos.obra_id = ?', [obra_id]);
          // Consultar los Insumos involucrados
          const insumos = await db.getAllAsync('SELECT insumos.* FROM insumos INNER JOIN obrainsumos ON obrainsumos.insumo_id = insumos.id WHERE obrainsumos.obra_id = ?', [obra_id]);
          // Consultar cronogramas (opcional)
          let cronogramas = null;
          try {
              cronogramas = await db.getAllAsync('SELECT cronogramas.* FROM cronogramas INNER JOIN obrarhumanos ON obrarhumanos.id = cronogramas.obrarhumano_id WHERE obrarhumanos.obra_id = ?', [obra_id]);
          } catch (error) {
          }

          // Consultar cliente
          let cliente = null;
          try {
              cliente = await db.getFirstAsync('SELECT clientes.* FROM clientes INNER JOIN obras ON obras.cliente_id = clientes.id WHERE obras.id = ?', [obra_id]);
          } catch (error) {
          }

          // Preparar el nombre del archivo
          const originalName = `Obra ${obra.codigo}-${obra.obra}.fik`;

          // Preparar los datos para exportar
          const fichero = [
              { type: "header", version: "1.0.0", author: "Lic. Alexei Gómez Ruiz", comment: "Exportado desde ENCODIGO APK", platform: "APK", date: new Date().toISOString().split('T')[0] },
              { type: "database", name: "encodigo" },
              { type: "table", name: "obras", database: "encodigo", data: obra },
              { type: "table", name: "cliente", database: "encodigo", data: cliente },
              { type: "table", name: "obrapartidas", database: "encodigo", data: obrapartidas },
              { type: "table", name: "obrasubpartidas", database: "encodigo", data: obrasubpartidas },
              { type: "table", name: "obrarhumanos", database: "encodigo", data: obrarhumanos },
              { type: "table", name: "obraequipos", database: "encodigo", data: obraequipos },
              { type: "table", name: "obrainsumos", database: "encodigo", data: obrainsumos },
              { type: "table", name: "insumosxequipos", database: "encodigo", data: insumosxequipos },
              { type: "table", name: "actividades", database: "encodigo", data: actividades },
              { type: "table", name: "equipos", database: "encodigo", data: equipos },
              { type: "table", name: "insumos", database: "encodigo", data: insumos },
              { type: "table", name: "cronogramas", database: "encodigo", data: cronogramas },
          ];

          // Convertir a JSON
          const data = JSON.stringify(fichero);
          return { fileName: originalName, data };
      } catch (error) {
          throw error;
      }
  };

  return (
    <View style={styles.container}>
      
     
      
      <ScreenHeader
        title="OBRAS"
        count={todos}
        onBack={() => router.back()}
       
      />
      <View style={styles.searchContainer}>
        <FontAwesome5 name="search" size={16} color="#667085" />
        <TextInput
          accessibilityLabel="Buscar obras"
          placeholder="Buscar por código, obra o cliente..."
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

      <ScrollView
        style={{ paddingHorizontal: 12 }}
        onScroll={({ nativeEvent }) => {
          const cercaDelFinal = nativeEvent.layoutMeasurement.height + nativeEvent.contentOffset.y
            >= nativeEvent.contentSize.height - 120;
          if (cercaDelFinal) cargarMas();
        }}
        scrollEventThrottle={300}
      >
        {busquedaCargada && obras.length === 0 && (
          <Text style={styles.emptyText}>
            {busqueda ? 'No hay obras que coincidan con la búsqueda.' : 'No hay obras registradas.'}
          </Text>
        )}
        {obras.map(obra => (
          <Swipeable
            key={obra.id}
            renderRightActions={() => (
              <RectButton
                accessibilityRole="button"
                accessibilityLabel={`Eliminar obra ${obra.obra}`}
                onPress={() => handleEliminarObra(obra.id)}
                style={styles.swipeDeleteAction}
              >
                <FontAwesome5 name="trash" size={18} color="#fff" />
              </RectButton>
            )}
          >
            <View style={commonStyles.detallesItemContainer}>            
            <Text style={{ fontSize: 12, paddingTop: 8, color: '#666' }} >
               {obra.codigo || ""} 
            </Text>
            <Link href={{ pathname: '/Preliminares', params: { obraId: String(obra.id), refrescar: 'false'  } }} asChild >
              <TouchableOpacity>
                <Text style={{ color: '#192f6a',  fontSize: 14, fontWeight: '800'}} >{obra.obra.toUpperCase()}</Text> 
              </TouchableOpacity>
            </Link>   
            <Text style={{fontSize: 12, flex: 1, flexShrink: 1}} 
                numberOfLines={1} 
                ellipsizeMode="tail"
              >
                Cliente: {obra.cliente}
              </Text>

            <View style={{ flexDirection: 'row',  gap: 2, marginTop: 2, marginBottom: 2, justifyContent: 'space-between' }}>
              <View style={{ alignItems: 'center', flex: 1, minWidth: 60 }}>
                <Text style={{ fontSize: 14, color: '#666' }}>Precio</Text>
                <Text style={{ fontSize: 14, fontWeight: 'bold' }}>  ${Number(obra.precio ?? 0).toFixed(2)}</Text>
              </View>
               <View style={{ alignItems: 'center', flex: 1, minWidth: 20, textAlign: 'center'  }}>
                <Text style={{ fontSize: 14, color: '#666' }}>OO</Text>
                <Text style={{ fontSize: 14 }}> {Number(obra.objetos_asignados ?? 0)}</Text>
              </View>
              <View style={{ alignItems: 'center', flex: 1, minWidth: 40, textAlign: 'center'  }}>
                <Text style={{ fontSize: 14, color: '#666' }}>RC </Text>
                <Text style={{ fontSize: 14 }}> {Number(obra.renglones_asignados ?? 0)}</Text>
              </View> 
              <View style={{ alignItems: 'center', flex: 1, minWidth: 20, textAlign: 'center'  }}>
                <Text style={{ fontSize: 14, color: '#666', textAlign: 'center' }}>PS </Text>
                <Text style={{ fontSize: 14,  textAlign: 'center' }}> {Number(obra.Incremento ?? 1)}</Text>
              </View> 
            </View> 

           

            <View style={styles.botonesListadoObras}> 
              <View style={styles.botonesContainer}>               
                <TouchableOpacity 
                  onPress={() => handleEditarObra(obra)} 
                  style={[
                    commonStyles.buttonObraFlotante, 
                    {backgroundColor: "#4b86b4"}, 
                    isPremiumDisabled() && { opacity: 0.3 }
                  ]}
                  disabled={isPremiumDisabled()}
                >
                  <FontAwesome5 name="edit" size={15} color={isPremiumDisabled() ? '#999' : '#ffffff'} />
                </TouchableOpacity>
                
                <TouchableOpacity
                 // onPress={() => handleExportarObraWORD(obra)}
                 onPress={() => preguntarDestinoExportacion(obra)}
                  style={[
                    commonStyles.buttonObraFlotante, 
                    {backgroundColor: "#8e44ad"}, 
                    exportando && { opacity: 0.5 }
                  ]}
                  disabled={exportando}
                >
                  {exportando && String(obraId) === String(obra.id) ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <FontAwesome5 name="file-word" size={15} color={exportando ? '#999' : '#ffffff'} />
                  )}
                </TouchableOpacity>
              </View>

              <View>
                <TouchableOpacity 
                  accessibilityRole="button"
                  accessibilityLabel={`Ver detalles de partidas de ${obra.obra || obra.codigo || 'la obra'}`}
                  onPress={() => handlePartidaDetalles(obra)}
                  style={[
                    commonStyles.buttonObraFlotante, 
                    {backgroundColor: "#4b86b4"}, 
                    isPremiumDisabled() && { opacity: 0.3 }
                  ]}
                  disabled={isPremiumDisabled()}
                >
                  <FontAwesome5 name="cog" size={15} color={isPremiumDisabled() ? '#999' : '#ffffff'} />
                </TouchableOpacity>
              </View>
            </View>
           
            {obra.obra_activa ? (
              <View style={commonStyles.etiquetaObraActiva}>
                <FontAwesome5 name="check-circle" size={15} color="#192f6a" />
                
                <Text style={{ fontSize: 14, color: '#192f6a', fontWeight: 'bold' }}>
                  OBRA ACTIVA
                </Text>
              </View>
            ) : (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Activar obra ${obra.obra}`}
                onPress={() => activarObra(obra)}
                style={commonStyles.etiquetaObraInactiva}
              >
                <FontAwesome5 name="check-circle" size={15} color="#999" />
                <Text style={styles.activateWorkButtonText}>Activar</Text>
              </TouchableOpacity>
            )}
            
            </View>
          </Swipeable>
        ))}
      </ScrollView>

      {/* Alerta de licencia no activa */}
      {showLicenseAlert && (
        <View style={styles.alertOverlay}>
          <View style={styles.alertContainer}>
            <View style={styles.alertHeader}>
              <Text style={styles.alertTitle}>{getLicenseAlertTitle()}</Text>
              <TouchableOpacity onPress={() => setShowLicenseAlert(false)} style={styles.alertCloseButton}>
                <Text style={styles.alertCloseText}>×</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.alertMessage}>
              {getLicenseAlertMessage()}
            </Text>
            <Link href="/Licencia" style={styles.alertButton}>
              <Text style={styles.alertButtonText}>Ir a Zona de Licencia</Text>
            </Link>
          </View>
        </View>
      )}

     
      
      <Pressable 
        onPress={() => {
          if (!isPremiumDisabled() && resumen.totalObras >= 3) {
            // Opcional: mostrar alerta cuando se alcanza el límite
          Alert.alert(
            'Límite de obras alcanzado',
            'Has alcanzado el máximo de obras permitidas. Actualiza a Premium para crear obras ilimitadas.',
            [
              { text: 'Cancelar', style: 'cancel' },
              { 
                text: 'Ir a Zona de Licencia', 
                onPress: () => router.push('/Licencia'),
                style: 'default'
              }
            ]
          );
          } else {
            abrirNuevoObra();
          }
        }} 
        style={[
                  commonStyles.buttonFlotante,                    
                  isPremiumDisabled() && { opacity: 0.3 }
                ]}
                disabled={isPremiumDisabled()}  
      >
        <FontAwesome5 name="plus" size={20} color={isPremiumDisabled() ? '#999' : '#fff'} />
      </Pressable>

      
       { (isPremiumDisabled() || lalicencia?.licenseKey === 'TRIAL') ? (          
            <Pressable
              onPress={() => setShowLicenseAlert(true)}
              style={{ marginLeft: 8, marginRight: 8, position: 'absolute', top: 28, left: 150 }}
            >
              <FontAwesome5 name="exclamation-triangle" size={20} color="#ff9800" />
            </Pressable>            
          ) : null
        }

      <Modal 
        visible={modalVisible} 
        animationType="slide"         
        transparent={false}
        onRequestClose={cancelarFormulario}
      >
        <ScrollView style={styles.modalContainer}>
          <Text style={styles.modalTitle}>
            {editarId ? 'Editar Obra' : 'Agregar Nueva Obra'}
          </Text>

          <View style={styles.formSection}>
            <Text style={styles.formSectionTitle}>Datos generales</Text>
            <Text style={styles.label}>Código</Text>
            <TextInput
              style={styles.input}
              value={formData.codigo}
              onChangeText={text => handleChange('codigo', text)}
            />

            <Text style={styles.label}>Nombre</Text>
            <TextInput
              style={styles.input}
              value={formData.obra}
              onChangeText={text => handleChange('obra', text)}
            />

            <Text style={styles.label}>Cliente</Text>
            <View style={styles.pickerWrapper}>
              <Picker
                selectedValue={formData.cliente_id}
                onValueChange={value => handleChange('cliente_id', value)}
              >
                {clientes.map(c => (
                  <Picker.Item key={c.id} label={c.cliente} value={String(c.id)} />
                ))}
              </Picker>
            </View>

            <Text style={styles.label}>Perfil salarial</Text>
            <View style={styles.pickerWrapper}>
              <Picker
                selectedValue={formData.perfilsalarial_id}
                onValueChange={value => handleChange('perfilsalarial_id', value)}
              >
                {perfilsalariales.map(p => (
                  <Picker.Item
                    key={p.IDPerfilSalarial}
                    label={p.PerfilSalarial}
                    value={String(p.IDPerfilSalarial)}
                  />
                ))}
              </Picker>
            </View>
          </View>

          <View style={styles.formSection}>
            <Text style={styles.formSectionTitle}>Coeficientes de distribución</Text>
            <Text style={styles.label}>Gastos asociados a la producción</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={formData.p100gastos}
              onChangeText={text => handleChange('p100gastos', text)}
            />

            <Text style={styles.label}>Gastos generales y de administración</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={formData.p100gastosgeneralesadministracion}
              onChangeText={text =>
                handleChange('p100gastosgeneralesadministracion', text)
              }
            />

            <Text style={styles.label}>
              Gastos por financiamiento entregado a la OSDE
            </Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={formData.p100osde}
              onChangeText={text => handleChange('p100osde', text)}
            />
          </View>

          <View style={styles.formSection}>
            <Text style={styles.formSectionTitle}>Otros coeficientes (%)</Text>
            <Text style={styles.label}>Utilidades</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={formData.p100utilidades}
              onChangeText={text => handleChange('p100utilidades', text)}
            />

            <Text style={styles.label}>Impuestos</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={formData.p100impuestos}
              onChangeText={text => handleChange('p100impuestos', text)}
            />

            <Text style={styles.label}>Vacaciones</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={formData.p100vacaciones}
              onChangeText={text => handleChange('p100vacaciones', text)}
            />

            <Text style={styles.label}>Contribuciones</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={formData.p100contribuciones}
              onChangeText={text => handleChange('p100contribuciones', text)}
            />

            <Text style={styles.label}>Impuestos sobre fuerza de trabajo</Text>
            <TextInput
              style={styles.input}
              keyboardType="numeric"
              value={formData.p100impuestosft}
              onChangeText={text => handleChange('p100impuestosft', text)}
            />
          </View>

          <View style={styles.formSection}>
            <Text style={styles.formSectionTitle}>Observaciones</Text>
            <TextInput
              style={[styles.input, { height: 80 }]}
              multiline
              value={formData.observaciones}
              onChangeText={text => handleChange('observaciones', text)}
            />
          </View>

          <View style={styles.buttonsRow}>
            <TouchableOpacity
              style={commonStyles.buttonAgregar}
              onPress={GuardarObra}
            >
              <Text style={commonStyles.buttonTextAgregar}>
                {editarId ? 'Guardar' : 'Agregar'}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={commonStyles.buttonCancelar}
              onPress={cancelarFormulario}
            >
              <Text style={commonStyles.buttonTextAgregar}>Cancelar</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
        
      </Modal>

      <Modal
        visible={recalculandoPerfil}
        transparent
        animationType="fade"
        onRequestClose={() =>
          Alert.alert(
            'Actualización en curso',
            'Espera a que termine el recálculo del perfil salarial.'
          )
        }
      >
        <View style={styles.recalculoOverlay}>
          <View style={styles.recalculoContainer}>
            <ActivityIndicator size="large" color="#4b86b4" />
            <Text style={styles.recalculoTitle}>
              Actualizando el perfil salarial
            </Text>
            <Text style={styles.recalculoMessage}>{recalculoEtapa}</Text>
            {totalRenglonesRecalcular > 0 && (
              <>
                <View style={styles.recalculoProgressTrack}>
                  <View
                    style={[
                      styles.recalculoProgressFill,
                      {
                        width: `${
                          (renglonesRecalculados / totalRenglonesRecalcular) * 100
                        }%`,
                      },
                    ]}
                  />
                </View>
                <Text style={styles.recalculoCount}>
                  {renglonesRecalculados} de {totalRenglonesRecalcular}
                </Text>
              </>
            )}
            <Text style={styles.recalculoHint}>
              Puede tardar un momento si el listado es grande.
            </Text>
          </View>
        </View>
      </Modal>

      <Modal
        visible={duplicarModalVisible}
        animationType="slide"
        transparent={false}
        onRequestClose={() => setDuplicarModalVisible(false)}
      >
        <ScrollView style={styles.modalContainer}>
          <Text style={styles.modalTitle}>Duplicar Obra</Text>

          <Text style={styles.label}>Código</Text>
          <TextInput
            style={styles.input}
            value={duplicarFormData.codigo}
            onChangeText={text => handleChangeDuplicar('codigo', text)}
          />

          <Text style={styles.label}>Obra</Text>
          <TextInput
            style={styles.input}
            value={duplicarFormData.obra}
            onChangeText={text => handleChangeDuplicar('obra', text)}
          />

          <View style={styles.buttonsRow}>
            <Button title="Duplicar" onPress={async () => {
              if (!duplicarFormData.codigo.trim() || !duplicarFormData.obra.trim()) {
                Alert.alert('Validación', 'Debe completar Código y Obra');
                return;
              }
              const obraDuplicada = await handleDuplicarObra(
                obraADuplicar,
                duplicarFormData.codigo,
                duplicarFormData.obra
              );
              if (obraDuplicada) setDuplicarModalVisible(false);
            }} />
            <Button title="Cancelar" color="red" onPress={() => setDuplicarModalVisible(false)} />
          </View>
        </ScrollView>
      </Modal>

    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  emptyText: { textAlign: 'center', marginTop: 20, fontStyle: 'italic', color: '#666' },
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
  obraItem: { padding: 12, borderBottomWidth: 1, borderColor: '#ccc' },
  obraCodigo: { fontWeight: 'bold', fontSize: 16, marginBottom: 4 },

  modalContainer: { paddingHorizontal: 20, backgroundColor: '#f9f9f9', marginBottom: 40, paddingVertical: 20 },
  modalTitle: { fontSize: 22, fontWeight: 'bold', marginBottom: 12, textAlign: 'center' },
  formSection: {
    marginTop: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e4e7ec',
  },
  formSectionTitle: {
    color: '#192f6a',
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 4,
  },
  recalculoOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  recalculoContainer: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    padding: 22,
    borderRadius: 12,
    backgroundColor: '#fff',
  },
  recalculoTitle: {
    marginTop: 16,
    color: '#192f6a',
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  recalculoMessage: {
    marginTop: 8,
    color: '#344054',
    textAlign: 'center',
  },
  recalculoProgressTrack: {
    width: '100%',
    height: 8,
    marginTop: 16,
    overflow: 'hidden',
    borderRadius: 4,
    backgroundColor: '#e4e7ec',
  },
  recalculoProgressFill: {
    height: '100%',
    borderRadius: 4,
    backgroundColor: '#4b86b4',
  },
  recalculoCount: {
    marginTop: 6,
    color: '#475467',
    fontSize: 12,
  },
  recalculoHint: {
    marginTop: 14,
    color: '#667085',
    fontSize: 12,
    textAlign: 'center',
  },
  label: { fontWeight: '600', marginTop: 12 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 5, padding: 8, marginTop: 4, backgroundColor: '#fff' },
  pickerWrapper: { borderWidth: 1, borderColor: '#ccc', borderRadius: 5, marginTop: 4, backgroundColor: '#fff' },
  buttonsRow: { flexDirection: 'row', justifyContent: 'space-between',  marginHorizontal: 16, marginBottom: 16, paddingVertical: 10 },
  botonesContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    paddingRight: 2,
    gap: 2,
    marginVertical: 10,
  },

  botonesListadoObras: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    width: '100%',
    paddingRight: 35,
  },
  activateWorkButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: '#4b86b4',
    borderRadius: 6,
    paddingVertical: 8,
    marginTop: 8,
  },
  activateWorkButtonText: {
    color: '#999',
    fontSize: 12,
    fontWeight: '600',
  },
  swipeDeleteAction: {
    backgroundColor: '#c62828',
    justifyContent: 'center',
    alignItems: 'center',
    width: 72,
    marginVertical: 4,
    borderRadius: 6,
  },

  alertOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  alertContainer: {
    backgroundColor: 'white',
    padding: 20,
    borderRadius: 10,
    width: '90%',
    maxWidth: 400,
    alignItems: 'center',
  },
  alertTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 10,
    color: '#333',
  },
  alertMessage: {
    fontSize: 14,
    textAlign: 'center',
    marginBottom: 20,
    color: '#666',
    lineHeight: 20,
  },
  alertButton: {
    backgroundColor: '#4a71c7',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 5,
    marginTop: 10,
  },
  alertButtonText: {
    color: 'white',
    fontSize: 16,
    fontWeight: 'bold',
  },
  alertHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 15,
    width: '100%',
  },
  alertCloseButton: {
    padding: 5,
    borderRadius: 5,
    backgroundColor: '#f0f0f0',
  },
  alertCloseText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#666',
  },
});


