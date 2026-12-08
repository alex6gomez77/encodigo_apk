import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Pressable
} from 'react-native';
import { Alert } from '../utils/notifications';
import Modal from './NotificationModal';
import { AppText as Text, AppTextInput as TextInput } from './AppText';

import { commonStyles } from '../styles/commonStyles.js';
import { useSQLiteContext } from 'expo-sqlite';
import { FontAwesome5 } from '@expo/vector-icons';
import ScreenHeader from './ScreenHeader';

export default function FirmasScreen() {
  return (
    <View style={styles.container}>
      <Main />
    </View>
  );
}

function Main() {
  const db = useSQLiteContext();

  const [firmas, setFirmas] = useState([]);
  const [resumen, setResumen] = useState({
    totalFirmas: 0,
  });

  // Cargar datos firmas
  async function loadDatos() {
    try {
      // Cargar firmas
      const listaFirmas = await db.getAllAsync(
        'SELECT * FROM firmas ORDER BY nombre COLLATE NOCASE'
      );
      setFirmas(listaFirmas);
      
      // Resumen: conteo firmas
      const totalFirmasRes = await db.getFirstAsync('SELECT COUNT(*) AS total FROM firmas');

      setResumen({
        totalFirmas: totalFirmasRes?.total ?? 0,
      });

    } catch (e) {
      const detalle = e instanceof Error ? e.message : String(e);
      Alert.alert('Error', `No se pudieron cargar las firmas. ${detalle}`);
    }
  }

  useEffect(() => {
    if (db) loadDatos();
  }, [db]);

  // Funciones CRUD
  async function agregarFirma(
    nombre,
    cargo,
    telefono,
    correo
  ) {
    if (!nombre.trim()) {
      Alert.alert('Validación', 'Ingresa el nombre del firmante.');
      return false;
    }
    try {
      await db.runAsync(
        `INSERT INTO firmas 
          (nombre, cargo, telefono, correo)
         VALUES (?, ?, ?, ?)`,
        nombre.trim(),
        cargo.trim(),
        telefono.trim(),
        correo.trim()
      );
      await loadDatos();
      return true;
    } catch (e) {
      const detalle = e instanceof Error ? e.message : String(e);
      Alert.alert('Error', `No se pudo agregar el firmante. ${detalle}`);
      return false;
    }
  }

  async function eliminarFirma(id) {
    Alert.alert(
      'Confirmar borrado',
      '¿Seguro quieres eliminar esta firma?',
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            try {
              await db.runAsync('DELETE FROM firmas WHERE id = ?', id);
              await loadDatos();
            } catch (e) {
              const detalle = e instanceof Error ? e.message : String(e);
              Alert.alert('Error', `No se pudo eliminar el firmante. ${detalle}`);
            }
          },
        },
      ]
    );
  }

  async function guardarEdicion(
    editarId,
    nombre,
    cargo,
    telefono,
    correo
  ) {
    if (!nombre.trim()) {
      Alert.alert('Validación', 'Ingresa el nombre del firmante.');
      return false;
    }
    try {
      await db.runAsync(
        `UPDATE firmas SET
           nombre = ?,
           cargo = ?,
           telefono = ?,
           correo = ?
         WHERE id = ?`,
        nombre.trim(),
        cargo.trim(),
        telefono.trim(),
        correo.trim(),
        editarId
      );
      await loadDatos();
      return true;
    } catch (e) {
      const detalle = e instanceof Error ? e.message : String(e);
      Alert.alert('Error', `No se pudo actualizar el firmante. ${detalle}`);
      return false;
    }
  }

  return (
    <>      
      <Content
        firmas={firmas}
        onAgregar={agregarFirma}
        onEliminar={eliminarFirma}
        onGuardarEdicion={guardarEdicion}
        resumen={resumen}
      />
    </>
  );
}

function Content({ firmas, onAgregar, onEliminar, onGuardarEdicion, resumen }) {
  const [modalVisible, setModalVisible] = useState(false);

  const [nombre, setNombre] = useState('');
  const [cargo, setCargo] = useState('');
  const [telefono, setTelefono] = useState('');
  const [correo, setCorreo] = useState('');

  const [editarId, setEditarId] = useState(null);

  const firmaInputRef = useRef(null);

  useEffect(() => {
    if (modalVisible && firmaInputRef.current) {
      firmaInputRef.current.focus();
    }
  }, [modalVisible]);

  function limpiarCampos() {
    setNombre('');
    setCargo('');
    setTelefono('');
    setCorreo('');
    setEditarId(null);
  }

  function abrirModalParaAgregar() {
    limpiarCampos();
    setModalVisible(true);
  }

  function iniciarEdicion(item) {
    setEditarId(item.id);
    setNombre(item.nombre ?? '');
    setCargo(item.cargo ?? '');
    setTelefono(item.telefono ?? '');
    setCorreo(item.correo ?? '');
    setModalVisible(true);
  }

  async function handleGuardar() {
    const guardado = editarId
      ? await onGuardarEdicion(
        editarId,
        nombre,
        cargo,
        telefono,
        correo
      )
      : await onAgregar(
        nombre,
        cargo,
        telefono,
        correo
      );
    if (!guardado) return;

    limpiarCampos();
    setModalVisible(false);
  }

  function handleCancelar() {
    limpiarCampos();
    setModalVisible(false);
  }

  return (
    <View style={styles.contentContainer}>
      <ScreenHeader
        title="FIRMAS"
        count={resumen.totalFirmas}
        backHref="/Configuracion"
      />

      <ScrollView contentContainerStyle={styles.listContent}>
        {firmas.length === 0 ? (
          <View style={styles.emptyState}>
            <FontAwesome5 name="signature" size={32} color="#9aa8bd" />
            <Text style={styles.emptyTitle}>Aún no hay firmantes</Text>
            <Text style={styles.emptyDescription}>
              Agrega las personas responsables de firmar tus documentos.
            </Text>
          </View>
        ) : (
          firmas.map((item) => (
            <View style={styles.signatureCard} key={item.id}>
              <View style={styles.signatureHeader}>
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {item.nombre?.trim()?.charAt(0)?.toUpperCase() ?? '?'}
                  </Text>
                </View>
                <View style={styles.signatureIdentity}>
                  <Text style={styles.signatureName}>{item.nombre}</Text>
                  <Text style={styles.signatureRole}>
                    {item.cargo || 'Sin cargo especificado'}
                  </Text>
                </View>
              </View>
              {item.telefono ? (
                <View style={styles.contactRow}>
                  <FontAwesome5 name="phone-alt" size={13} color="#718096" />
                  <Text style={styles.contactText}>{item.telefono}</Text>
                </View>
              ) : null}
              {item.correo ? (
                <View style={styles.contactRow}>
                  <FontAwesome5 name="envelope" size={13} color="#718096" />
                  <Text style={styles.contactText}>{item.correo}</Text>
                </View>
              ) : null}
              <View style={styles.actions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Editar a ${item.nombre}`}
                  style={styles.actionButton}
                  onPress={() => iniciarEdicion(item)}
                >
                  <FontAwesome5 name="edit" size={14} color="#192f6a" />
                  <Text style={styles.editActionText}>Editar</Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Eliminar a ${item.nombre}`}
                  style={styles.actionButton}
                  onPress={() => onEliminar(item.id)}
                >
                  <FontAwesome5 name="trash" size={14} color="#c0392b" />
                  <Text style={styles.deleteActionText}>Eliminar</Text>
                </Pressable>
              </View>
            </View>
          ))
        )}
      </ScrollView>

       <Pressable
          style={commonStyles.buttonFlotante}
          onPress={() => abrirModalParaAgregar()}
        >
          <FontAwesome5 name="plus" size={20} color="white" />
        </Pressable>

      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={handleCancelar}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContainer}>
            <Text style={styles.modalTitle}>
              {editarId ? 'Editar Firma' : 'Agregar Firma'}
            </Text>

            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{paddingBottom: 16}}>
              <Text style={styles.label}>Nombre del Firmante</Text>
              <TextInput
                ref={firmaInputRef}
                style={styles.input}
                placeholder="Nombre del Firmante"
                value={nombre}
                onChangeText={setNombre}
                autoFocus={true}
              />
              <Text style={styles.label}>Cargo</Text>
              <TextInput
                style={styles.input}
                placeholder="Cargo"
                value={cargo}
                onChangeText={setCargo}
              />
              <Text style={styles.label}>Teléfono</Text>
              <TextInput
                style={styles.input}
                placeholder="Teléfono"
                value={telefono}
                onChangeText={setTelefono}
                keyboardType="phone-pad"
              />
              <Text style={styles.label}>Correo</Text>
               <TextInput
                style={styles.input}
                placeholder="Correo"
                value={correo}
                onChangeText={setCorreo}
                keyboardType="email-address"
                autoCapitalize="none"
              />
              

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 12 }}>
                <TouchableOpacity style={commonStyles.buttonAgregar} onPress={handleGuardar} >
                  <Text style={commonStyles.buttonTextAgregar}>{editarId ? "GUARDAR" : "AGREGAR"}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={commonStyles.buttonCancelar} onPress={handleCancelar} >
                  <Text style={commonStyles.buttonTextAgregar}>CANCELAR</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f3f6fb' },
  contentContainer: {
    flex: 1,
    backgroundColor: '#f3f6fb',
  },
  listContent: {
    flexGrow: 1,
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 100,
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 30,
    paddingVertical: 50,
  },
  emptyTitle: {
    color: '#192f6a',
    fontSize: 17,
    fontWeight: '700',
    marginTop: 16,
  },
  emptyDescription: {
    color: '#718096',
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    marginTop: 6,
  },
  signatureCard: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#e5eaf2',
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#192f6a',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  signatureHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  avatar: {
    width: 42,
    height: 42,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#edf2fc',
    borderRadius: 21,
    marginRight: 12,
  },
  avatarText: {
    color: '#192f6a',
    fontSize: 17,
    fontWeight: '700',
  },
  signatureIdentity: {
    flex: 1,
  },
  signatureName: {
    color: '#192f6a',
    fontSize: 16,
    fontWeight: '700',
  },
  signatureRole: {
    color: '#718096',
    fontSize: 13,
    marginTop: 3,
  },
  contactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  contactText: {
    flex: 1,
    color: '#4a5568',
    fontSize: 13,
    marginLeft: 9,
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    borderTopWidth: 1,
    borderTopColor: '#edf0f5',
    marginTop: 14,
    paddingTop: 10,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginLeft: 8,
  },
  editActionText: {
    color: '#192f6a',
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 6,
  },
  deleteActionText: {
    color: '#c0392b',
    fontSize: 13,
    fontWeight: '600',
    marginLeft: 6,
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
    borderRadius: 14,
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
});