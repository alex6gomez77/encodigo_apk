import { useEffect, useState } from 'react';
import { View, StyleSheet, ScrollView, Pressable } from 'react-native';
import { Alert } from '../utils/notifications';
import { useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText as Text, AppTextInput as TextInput, AppButton as Button } from './AppText';
import { Picker } from '@react-native-picker/picker';
import ScreenHeader from './ScreenHeader';

const TIPO_MATERIAL = 1;

export default function AgregarSuministroScreen() {
  const db = useSQLiteContext();
  const router = useRouter();
  const [codigo, setCodigo] = useState('');
  const [nombre, setNombre] = useState('');
  const [unidad, setUnidad] = useState('');
  const [precio, setPrecio] = useState('');
  const [peso, setPeso] = useState('');
  const [unidades, setUnidades] = useState([]);

  useEffect(() => {
    let activa = true;

    const cargarUnidades = async () => {
      try {
        const lista = await db.getAllAsync(
          `SELECT um, unidadmedida, umedicion
           FROM unidadesmedidas
           ORDER BY unidadmedida COLLATE NOCASE, um`
        );
        if (activa) setUnidades(lista);
      } catch (error) {
        if (activa) {
          const detalle = error instanceof Error ? error.message : String(error);
          Alert.alert('Error', `No se pudieron cargar las unidades de medida. ${detalle}`);
        }
      }
    };

    cargarUnidades();
    return () => {
      activa = false;
    };
  }, [db]);

  const handleGuardar = async () => {
    const codigoLimpio = codigo.trim();
    const nombreLimpio = nombre.trim();
    const precioTexto = precio.trim().replace(',', '.');
    const precioNumerico = Number(precioTexto);
    const pesoTexto = peso.trim().replace(',', '.');
    const pesoNumerico = pesoTexto ? Number(pesoTexto) : null;

    if (!codigoLimpio) {
      Alert.alert('Validación', 'Debe ingresar un código para el suministro.');
      return;
    }
    if (codigoLimpio.length > 50) {
      Alert.alert('Validación', 'El código no puede superar los 50 caracteres.');
      return;
    }
    if (!nombreLimpio) {
      Alert.alert('Validación', 'Debe ingresar el nombre del suministro.');
      return;
    }
    if (nombreLimpio.length > 128) {
      Alert.alert('Validación', 'El nombre no puede superar los 128 caracteres.');
      return;
    }
    if (!unidad || !unidades.some((item) => String(item.um) === unidad)) {
      Alert.alert('Validación', 'Seleccione una unidad de medida válida.');
      return;
    }
    if (!precioTexto || !Number.isFinite(precioNumerico) || precioNumerico < 0) {
      Alert.alert('Validación', 'Ingrese un precio válido mayor o igual que cero.');
      return;
    }
    if (pesoTexto && (!Number.isFinite(pesoNumerico) || pesoNumerico < 0)) {
      Alert.alert('Validación', 'El peso debe ser un número mayor o igual que cero.');
      return;
    }

    try {
      await db.withTransactionAsync(async () => {
        const existente = await db.getFirstAsync(
          `SELECT IDRecurso
           FROM recursos
           WHERE UPPER(TRIM(IDRecurso)) = UPPER(?)
           LIMIT 1`,
          codigoLimpio
        );
        if (existente) {
          throw new Error(`El código ${codigoLimpio} ya está registrado.`);
        }

        const resultado = await db.runAsync(
          `INSERT INTO recursos
            (IDRecurso, Recurso, Tipo, UM, Precio, Peso, Activo, PrecioPropio)
           VALUES (?, ?, ?, ?, ?, ?, 1, 1)`,
          codigoLimpio,
          nombreLimpio,
          TIPO_MATERIAL,
          unidad,
          precioNumerico,
          pesoNumerico
        );
        if (resultado.changes !== 1) {
          throw new Error('La base de datos no confirmó el registro del suministro.');
        }
      });

      Alert.alert('Éxito', 'Suministro de Precio Propio guardado.');
      router.back();
    } catch (error) {
      const detalle = error instanceof Error ? error.message : String(error);
      Alert.alert('Error', `No se pudo guardar el suministro. ${detalle}`);
    }
  };

  return (
    <View style={styles.container}>
      <ScreenHeader title="SUMINISTRO DE PRECIO PROPIO" onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.label}>Código</Text>
        <TextInput
          accessibilityLabel="Código del suministro"
          style={styles.input}
          value={codigo}
          onChangeText={setCodigo}
          maxLength={50}
          autoCapitalize="characters"
        />
        <Text style={styles.label}>Nombre</Text>
        <TextInput
          accessibilityLabel="Nombre del suministro"
          style={styles.input}
          value={nombre}
          onChangeText={setNombre}
          maxLength={128}
        />
        <Text style={styles.label}>Tipo</Text>
        <Text style={styles.fixedValue}>Materiales</Text>
        <Text style={styles.ownPriceLabel}>SUMINISTRO DE PRECIO PROPIO</Text>
        <Text style={styles.label}>Unidad de medida</Text>
        <View style={styles.pickerWrapper}>
          <Picker selectedValue={unidad} onValueChange={setUnidad}>
            <Picker.Item label="Seleccione una unidad" value="" />
            {unidades.map((item) => (
              <Picker.Item
                key={item.um}
                label={`${item.unidadmedida || item.um}${item.umedicion ? ` (${item.umedicion})` : ''}`}
                value={String(item.um)}
              />
            ))}
          </Picker>
        </View>
        <Text style={styles.label}>Precio</Text>
        <TextInput
          accessibilityLabel="Precio del suministro"
          style={styles.input}
          value={precio}
          onChangeText={setPrecio}
          keyboardType="decimal-pad"
        />
        <Text style={styles.label}>Peso por unidad (kg, opcional)</Text>
        <TextInput
          accessibilityLabel="Peso por unidad en kilogramos, opcional"
          style={styles.input}
          value={peso}
          onChangeText={setPeso}
          keyboardType="decimal-pad"
        />
        
        <Pressable
          onPress={handleGuardar} 
          style={{
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#4b86b4',
            borderRadius: 5,
            minHeight: 44,
            paddingHorizontal: 14,
            paddingVertical: 9,            
          }}
        >
          <Text style={{color: '#fff'}}>Guardar</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  content: { padding: 16 },
  label: { marginTop: 8, fontWeight: '600' },
  fixedValue: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 6,
    padding: 12,
    marginTop: 4,
    color: '#555',
  },
  ownPriceLabel: {
    marginTop: 8,
    color: '#192f6a',
    fontSize: 12,
    fontWeight: '700',
  },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 6, padding: 8, marginTop: 4 },
  pickerWrapper: { borderWidth: 1, borderColor: '#ccc', borderRadius: 6, marginTop: 4 },
});
