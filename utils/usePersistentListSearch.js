import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { Alert } from './notifications';
import { actualizarFiltro } from '../db/database';

export function usePersistentListSearch(db, tablaId, busquedaId, nombreLista) {
  const [busqueda, setBusqueda] = useState('');
  const [busquedaCargada, setBusquedaCargada] = useState(false);
  const busquedaRef = useRef('');
  const busquedaInicializadaRef = useRef(false);

  const cambiarBusqueda = useCallback((valor) => {
    busquedaRef.current = valor;
    setBusqueda(valor);
  }, []);

  useFocusEffect(
    useCallback(() => {
      let activa = true;
      busquedaInicializadaRef.current = false;
      setBusquedaCargada(false);

      const cargarBusqueda = async () => {
        try {
          const [busquedaGuardada, filtroAnterior] = await Promise.all([
            db.getFirstAsync(
              'SELECT id, valor FROM filtros WHERE tabla_id = ? ORDER BY id DESC LIMIT 1',
              [busquedaId]
            ),
            db.getFirstAsync(
              'SELECT campo, valor FROM filtros WHERE tabla_id = ? ORDER BY id DESC LIMIT 1',
              [tablaId]
            ),
          ]);
          if (!activa) return;

          let valor = typeof busquedaGuardada?.valor === 'string'
            ? busquedaGuardada.valor
            : '';

          if (filtroAnterior?.campo === '*' && !busquedaGuardada) {
            if (filtroAnterior.valor) valor = filtroAnterior.valor;
            await actualizarFiltro(db, busquedaId, 'busqueda', valor);
          }
          if (!activa) return;

          busquedaRef.current = valor;
          setBusqueda(valor);
          busquedaInicializadaRef.current = true;
          setBusquedaCargada(true);
        } catch (error) {
          if (activa) {
            const detalle = error instanceof Error ? error.message : String(error);
            Alert.alert('Error', `No se pudo cargar la búsqueda de ${nombreLista}. ${detalle}`);
          }
        }
      };

      cargarBusqueda();

      return () => {
        activa = false;
        if (busquedaInicializadaRef.current) {
          actualizarFiltro(db, busquedaId, 'busqueda', busquedaRef.current).catch((error) => {
            const detalle = error instanceof Error ? error.message : String(error);
            Alert.alert('Error', `No se pudo guardar la búsqueda de ${nombreLista}. ${detalle}`);
          });
        }
      };
    }, [db, tablaId, busquedaId, nombreLista])
  );

  return { busqueda, cambiarBusqueda, busquedaCargada };
}
