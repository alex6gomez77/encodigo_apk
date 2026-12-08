import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { Alert } from '../utils/notifications';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { AppText as Text } from './AppText';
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

  useEffect(() => {
    let cancelado = false;
    setCargando(true);
    setErrorCarga('');
    setObra(null);
    setDetalles([]);

    const cargar = async () => {
      const id = Number(obraId);
      if (!Number.isSafeInteger(id) || id <= 0) {
        setErrorCarga('No se indicó una obra válida.');
        setCargando(false);
        return;
      }

      try {
        const [obraCargada, detallesCargados] = await Promise.all([
          db.getFirstAsync(
            'SELECT id, codigo, obra FROM obras WHERE id = ?',
            id
          ),
          db.getAllAsync(
            `SELECT IDObra, IDPresupuesto, IDPartida, IDSubPartida, Fila,
                    Concepto, Tipo, Importe, CoefAjuste, Activo, ImporteMO
             FROM partidaDetalles
             WHERE IDObra = ?
             ORDER BY IDPresupuesto ASC, IDPartida ASC, IDSubPartida ASC`,
            id
          ),
        ]);
        if (cancelado) return;
        if (!obraCargada) {
          throw new Error(`No se encontró la obra ${id}.`);
        }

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

  const renderDetalle = ({ item }) => {
    const esPartidaPrincipal = Number(item.Tipo) === 0;
    const importe = formatearValor(item.Importe);
    const importeMO = formatearValor(item.ImporteMO);
    const coeficiente = formatearValor(item.CoefAjuste);

    return (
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
          <Text style={styles.estado}>
            {Number(item.Activo) === 1 ? 'Activo' : 'Inactivo'}
          </Text>
        </View>
      </View>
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
        <View style={styles.obra}>
          <Text style={styles.nombreObra}>{obra.obra}</Text>
          {!!obra.codigo && <Text style={styles.codigoObra}>{obra.codigo}</Text>}
        </View>
      )}
      {cargando ? (
        <ActivityIndicator color="#4b86b4" style={styles.loading} />
      ) : errorCarga ? (
        <Text style={styles.mensaje}>{errorCarga}</Text>
      ) : (
        <FlatList
          data={detalles}
          keyExtractor={(item, index) =>
            `${item.IDPresupuesto}-${item.IDPartida}-${item.IDSubPartida}-${index}`
          }
          renderItem={renderDetalle}
          contentContainerStyle={styles.lista}
          ListEmptyComponent={
            <Text style={styles.mensaje}>Esta obra no tiene detalles de partidas.</Text>
          }
        />
      )}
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
  },
  nombreObra: {
    color: '#192f6a',
    fontSize: 16,
    fontWeight: 'bold',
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
  estado: {
    color: '#667085',
    fontSize: 12,
  },
  loading: {
    marginTop: 24,
  },
  mensaje: {
    color: '#667085',
    padding: 16,
    textAlign: 'center',
  },
});
