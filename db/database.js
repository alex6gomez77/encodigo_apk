export const obtenerFiltro = (db,tablaId) => {
  return db.getFirstSync(
    'SELECT * FROM filtros WHERE tabla_id = ? ORDER BY id DESC LIMIT 1',
    [tablaId]
  );
};

export const eliminarFiltro = (db, tablaId) => {
  return db.runAsync(`DELETE FROM filtros WHERE tabla_id = ?;`, [tablaId]);
  
}

export const actualizarFiltro = async (db, tablaId, campo, valor, filtro) => {
  
  await db.runAsync(`DELETE FROM filtros WHERE tabla_id = ?;`, [tablaId]);
  return db.runAsync(`INSERT INTO filtros (campo, signo, valor, filtro, tabla_id) VALUES (?, ?, ?, ?, ?)`,  
  campo, "=", valor, "'" +  filtro + "'", tablaId );
  
}

export const insertarDetallesPartidaPlantilla = async (db, obraId) => {
  const existentes = await db.getFirstAsync(
    'SELECT COUNT(*) AS total FROM partidaDetalles WHERE IDObra = ?',
    obraId
  );
  if (existentes?.total) {
    throw new Error(`La obra ${obraId} ya tiene detalles de partidas.`);
  }

  const plantilla = await db.getFirstAsync(
    'SELECT COUNT(*) AS total FROM plantillaSubPartidas'
  );
  if (!plantilla?.total) {
    throw new Error('La plantilla de subpartidas no contiene filas para inicializar la obra.');
  }

  const resultado = await db.runAsync(
    `INSERT INTO partidaDetalles
       (IDObra, IDPresupuesto, IDPartida, IDSubPartida, Fila, Tipo,
        Importe, CoefAjuste, Activo, ImporteMO)
     SELECT ?, 1, IDPartida, IDSubPartida, Fila, Tipo,
            'NULL', 'NULL', Activo, 'NULL'
     FROM plantillaSubPartidas
     ORDER BY IDPartida, IDSubPartida`,
    obraId
  );

  if (resultado.changes !== plantilla.total) {
    throw new Error(
      `No se pudieron crear todas las partidas de la obra ${obraId}: se esperaban ${plantilla.total} y se insertaron ${resultado.changes}.`
    );
  }

  return resultado.changes;
};



//OBJETOS DE OBRA
export const obtenerObjetosdeobras = (db) => {
  return db.getAllAsync(
    `SELECT objetosdeobras.* , generales.objetodeobra_activo as activo
    FROM objetosdeobras 
    LEFT JOIN generales ON generales.objetodeobra_activo = objetosdeobras.id 
    ORDER BY objetosdeobras.objetodeobra
    ` );
};

export const obtenerObjetodeobraActivo = (db) => {
  return db.getFirstAsync(
    'SELECT objetodeobra_activo FROM generales ORDER BY id LIMIT 1');
};

export const obtenerObjetosDeObra = (db, obraId) => {
  return db.getAllAsync(
    `WITH objetosAsignados AS (
       SELECT obra_id, objetodeobra_id
       FROM obra_objetosdeobras
       WHERE obra_id = ?
       UNION
       SELECT obra_id, objetodeobra_id
       FROM listadodecantidades
       WHERE obra_id = ?
     )
     SELECT
       objetosAsignados.objetodeobra_id,
       objetosdeobras.objetodeobra,
       COALESCE(obra_objetosdeobras.cantidad, 1) AS cantidad,
       COALESCE(obra_objetosdeobras.um, 'u') AS um,
       unidadesmedidas.unidadmedida,
       unidadesmedidas.umedicion,
       COALESCE(SUM(
         COALESCE(listadodecantidades.cantidad, 0) *
         CASE
           WHEN NULLIF(TRIM(COALESCE(listadodecantidades.IDRecurso, '')), '') IS NOT NULL
             THEN COALESCE(listadodecantidades.precioRecurso, listadodecantidades.precio, 0)
           ELSE COALESCE(listadodecantidades.precio, 0)
         END
       ), 0) AS precio
     FROM objetosAsignados
     INNER JOIN objetosdeobras
       ON objetosdeobras.id = objetosAsignados.objetodeobra_id
     LEFT JOIN obra_objetosdeobras
       ON obra_objetosdeobras.obra_id = objetosAsignados.obra_id
      AND obra_objetosdeobras.objetodeobra_id = objetosAsignados.objetodeobra_id
     LEFT JOIN unidadesmedidas
       ON unidadesmedidas.um = obra_objetosdeobras.um
     LEFT JOIN listadodecantidades
       ON listadodecantidades.obra_id = objetosAsignados.obra_id
      AND listadodecantidades.objetodeobra_id = objetosAsignados.objetodeobra_id
     GROUP BY
       objetosAsignados.objetodeobra_id,
       objetosdeobras.objetodeobra,
       obra_objetosdeobras.cantidad,
       obra_objetosdeobras.um,
       unidadesmedidas.unidadmedida,
       unidadesmedidas.umedicion
     ORDER BY objetosdeobras.objetodeobra COLLATE NOCASE`,
    obraId,
    obraId
  );
};

export const guardarDatosObjetoDeObra = async (db, obraId, objetoId, cantidad, um) => {
  const cantidadNumerica = Number(cantidad);
  if (!Number.isSafeInteger(Number(obraId)) || !Number.isSafeInteger(Number(objetoId))) {
    throw new Error('La obra o el objeto de obra no es válido.');
  }
  if (!Number.isFinite(cantidadNumerica) || cantidadNumerica <= 0) {
    throw new Error('La cantidad del objeto debe ser mayor que cero.');
  }
  if (typeof um !== 'string' || !um.trim()) {
    throw new Error('Seleccione una unidad de medida.');
  }

  await db.withTransactionAsync(async () => {
    const obra = await db.getFirstAsync('SELECT id FROM obras WHERE id = ?', Number(obraId));
    const objeto = await db.getFirstAsync(
      'SELECT id FROM objetosdeobras WHERE id = ?',
      Number(objetoId)
    );
    const unidad = await db.getFirstAsync(
      'SELECT um FROM unidadesmedidas WHERE um = ?',
      um.trim()
    );
    if (!obra || !objeto || !unidad) {
      throw new Error('La obra, el objeto o la unidad de medida ya no está disponible.');
    }

    const existente = await db.getFirstAsync(
      `SELECT obra_id
       FROM obra_objetosdeobras
       WHERE obra_id = ? AND objetodeobra_id = ?`,
      Number(obraId),
      Number(objetoId)
    );
    const resultado = existente
      ? await db.runAsync(
          `UPDATE obra_objetosdeobras
           SET cantidad = ?, um = ?
           WHERE obra_id = ? AND objetodeobra_id = ?`,
          cantidadNumerica,
          um.trim(),
          Number(obraId),
          Number(objetoId)
        )
      : await db.runAsync(
          `INSERT INTO obra_objetosdeobras
             (obra_id, objetodeobra_id, cantidad, um)
           VALUES (?, ?, ?, ?)`,
          Number(obraId),
          Number(objetoId),
          cantidadNumerica,
          um.trim()
        );
    if (resultado.changes !== 1) {
      throw new Error('La base de datos no confirmó los datos del objeto de obra.');
    }
  });
};

export const cantidadRenglonesAsignados = (db) => {
  return db.getFirstAsync(
    `SELECT COUNT(listadodecantidades.id) as cantidad 
     FROM listadodecantidades 
     JOIN generales ON generales.obra_activa == listadodecantidades.obra_id
    `
  );
};

export const establecerObjetodeobraActivo = (db, objetodeobra_id) => {
  return db.runAsync(
    `UPDATE generales SET 
    objetodeobra_activo=?
    `,
    [objetodeobra_id]
  );
}

//ETAPAS
export const obtenerEtapas = (db) => {
  return db.getAllAsync(
    `SELECT subetapas.*
    FROM subetapas 
    ORDER BY subetapas.IDSubEtapa, subetapas.SubEtapa
    ` );
};

export const activarEtapa = (db, IDSobreGrupo) => {
  return db.getFirstAsync(
    `SELECT subetapas.IDSubEtapa FROM subetapas WHERE IDSobreGrupo LIKE ?`, [IDSobreGrupo]);
};




// Contar total filtrado (útil para saber si hay más páginas)
export const contarRenglonesFiltrados = async (db, tablaId, busqueda) => {
  const filtro = await db.getFirstAsync(
    'SELECT * FROM filtros WHERE tabla_id = ? ORDER BY id DESC LIMIT 1',
    tablaId
  );

  const condiciones = [];
  const parametros = [];
  if (filtro?.valor && filtro.campo === 'rvariantes.IDSubGrupo') {
    condiciones.push('IDSubGrupo LIKE ?');
    parametros.push(`${filtro.valor}%`);
  }

  const termino = busqueda === undefined
    ? (filtro?.valor && filtro.campo !== 'rvariantes.IDSubGrupo' ? filtro.valor : '')
    : busqueda.trim();
  if (termino) {
    const patron = `%${termino}%`;
    condiciones.push('(IDRVariante LIKE ? OR RVariante LIKE ?)');
    parametros.push(patron, patron);
  }

  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const row = await db.getFirstAsync(
    `SELECT COUNT(*) AS total FROM rvariantes ${where}`,
    ...parametros
  );
  return row?.total ?? 0;
};


export const obtenerRenglonesPaginados = (db,limite = 50, offset = 0) => {
  return db.getAllSync(
    'SELECT * FROM rvariantes ORDER BY IDRVariante ASC LIMIT ? OFFSET ?',
    [limite, offset]
  );
};

export const obtenerRenglonesFiltrados = async (
  db,
  tablaId,
  limite = 50,
  offset = 0,
  busqueda
) => {
  const filtro = await db.getFirstAsync(
    'SELECT * FROM filtros WHERE tabla_id = ? ORDER BY id DESC LIMIT 1',
    tablaId
  );
  const consultaBase = `
    SELECT rvariantes.*,
           subgrupos.IDGrupo AS IDGrupo,
           subgrupos.SubGrupo,
           grupos.IDSobreGrupo AS IDSobreGrupo,
           grupos.Grupo,
           sobregrupos.SobreGrupo,
           unidadesmedidas.umedicion
    FROM rvariantes
    LEFT JOIN subgrupos ON subgrupos.IDSubGrupo = rvariantes.IDSubGrupo
    LEFT JOIN grupos ON grupos.IDGrupo = subgrupos.IDGrupo
    LEFT JOIN sobregrupos ON sobregrupos.IDSobreGrupo = grupos.IDSobreGrupo
    LEFT JOIN unidadesmedidas ON unidadesmedidas.um = rvariantes.UM
  `;
  
  const condiciones = [];
  const parametros = [];
  if (filtro?.valor && filtro.campo === 'rvariantes.IDSubGrupo') {
    condiciones.push('rvariantes.IDSubGrupo LIKE ?');
    parametros.push(`${filtro.valor}%`);
  }

  const termino = busqueda === undefined
    ? (filtro?.valor && filtro.campo !== 'rvariantes.IDSubGrupo' ? filtro.valor : '')
    : busqueda.trim();
  if (termino) {
    const patron = `%${termino}%`;
    condiciones.push('(rvariantes.RVariante LIKE ? OR rvariantes.IDRVariante LIKE ?)');
    parametros.push(patron, patron);
  }

  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  return db.getAllAsync(
    `${consultaBase}
     ${where}
     ORDER BY rvariantes.IDRVariante ASC LIMIT ? OFFSET ?`,
    ...parametros,
    limite,
    offset
  );
};

export const obtenerRenglonPorId = (db, id) => {
return db.getFirstAsync(
   `SELECT rvariantes.*,
           subgrupos.IDGrupo AS IDGrupo,
           subgrupos.SubGrupo,
           grupos.IDSobreGrupo AS IDSobreGrupo,
           grupos.Grupo,
           sobregrupos.SobreGrupo,
           unidadesmedidas.umedicion,
           (SELECT perfilsalarial.Incremento FROM perfilsalarial JOIN obras ON obras.perfilsalarial_id = perfilsalarial.IDPerfilSalarial JOIN generales ON generales.obra_activa = obras.id LIMIT 1) AS Incremento,
           (SELECT perfilsalarial.perfilsalarial FROM perfilsalarial JOIN obras ON obras.perfilsalarial_id = perfilsalarial.IDPerfilSalarial JOIN generales ON generales.obra_activa = obras.id LIMIT 1) AS perfilsalarial
    FROM rvariantes
   LEFT JOIN subgrupos ON subgrupos.IDSubGrupo = rvariantes.IDSubGrupo
   LEFT JOIN grupos ON grupos.IDGrupo = subgrupos.IDGrupo
   LEFT JOIN sobregrupos ON sobregrupos.IDSobreGrupo = grupos.IDSobreGrupo
   LEFT JOIN unidadesmedidas ON unidadesmedidas.um = rvariantes.UM
   WHERE rvariantes.IDRVariante = ?
   LIMIT 1`,
  id
);
};

export const obtenerDetallesDelRenglon = (db, id) => {
     
    return db.getAllAsync(
      ` SELECT crvariantes.norma, recursos.*, recursotipos.tiporecurso, unidadesmedidas.umedicion
        FROM crvariantes 
        LEFT JOIN recursos ON recursos.IDRecurso = crvariantes.IDRecurso 
        LEFT JOIN recursotipos ON recursotipos.idtiporecurso = recursos.Tipo 
        LEFT JOIN unidadesmedidas ON unidadesmedidas.um = recursos.UM 
        WHERE crvariantes.IDRVariante = ?
        ORDER BY crvariantes.IDRecurso
      `,
      id
    );  
  
  };



  

  ///// SECCIONES

  // Contar total filtrado (útil para saber si hay más páginas)
export const contarSeccionesFiltradas = (db,tablaId) => {
  const filtro = obtenerFiltro(db,tablaId);

  if (!filtro || !filtro.valor) {
    const row = db.getFirstSync('SELECT COUNT(*) as total FROM sobregrupos');
    return row ? row.total : 0;
  }

  const patron = `%${filtro.valor}%`;
  let row;
  if (filtro.campo == "*") {
    row = db.getFirstSync(
      'SELECT COUNT(*) as total FROM sobregrupos WHERE IDSobreGrupo LIKE ? OR SobreGrupo LIKE ?',
      [patron, patron]
    );
  } else if(filtro.campo == "sobregrupos.IDSobreGrupo") {
    row = db.getFirstSync(
      `SELECT COUNT(*) as total FROM sobregrupos WHERE ${filtro.campo} LIKE ?`,
      [`${filtro.valor}%`]
    );
  } else {
    row = db.getFirstSync(
      `SELECT COUNT(*) as total FROM sobregrupos WHERE ${filtro.campo} LIKE ?`,
      [patron]
    );
  }
  
  return row ? row.total : 0;
};


export const obtenerSeccionesFiltradas = (db,tablaId, limite = 50, offset = 0) => {
  const filtro = obtenerFiltro(db,tablaId);  
  
    if (!filtro || !filtro.valor) { 
      return db.getAllSync(
        ` SELECT sobregrupos.*
          FROM sobregrupos 
          ORDER BY IDSobreGrupo ASC LIMIT ? OFFSET ?
        `,
        [limite, offset]
      );
    }
  
    
    
  
    const patron = `%${filtro.valor}%`; 
    
    if (filtro.campo == "*") {
      return db.getAllSync(
        ` SELECT sobregrupos.*
          FROM sobregrupos           
          WHERE SobreGrupo LIKE ? OR IDSobreGrupo LIKE ? ORDER BY sobregrupos.IDSobreGrupo ASC LIMIT ? OFFSET ?`,
        [patron, patron, limite, offset]
      );
    } else if(filtro.campo == "sobregrupos.IDSobreGrupo") {
      
      return db.getAllSync(
        ` SELECT sobregrupos.*
          FROM sobregrupos 
          WHERE ${filtro.campo} LIKE ? ORDER BY sobregrupos.IDSobreGrupo ASC LIMIT ? OFFSET ?`,
        [`${filtro.valor}%`, limite, offset]
      );
    } else {      
        return db.getAllSync(
          ` SELECT sobregrupos.*
            FROM sobregrupos 
            WHERE ${filtro.campo} LIKE ? ORDER BY sobregrupos.IDSobreGrupo ASC LIMIT ? OFFSET ?`,
          [ patron, limite, offset]
        );     
    }


  };


  //CAPITULOS

  // Contar total filtrado (útil para saber si hay más páginas)
export const contarCapitulosFiltrados = async (db, tablaId, busqueda) => {
  const filtro = await db.getFirstAsync(
    'SELECT * FROM filtros WHERE tabla_id = ? ORDER BY id DESC LIMIT 1',
    tablaId
  );
  const condiciones = [];
  const parametros = [];
  if (filtro?.valor && filtro.campo === 'grupos.IDSobreGrupo') {
    condiciones.push('grupos.IDSobreGrupo LIKE ?');
    parametros.push(`${filtro.valor}%`);
  }

  const termino = busqueda === undefined
    ? (filtro?.valor && filtro.campo !== 'grupos.IDSobreGrupo' ? filtro.valor : '')
    : busqueda.trim();
  if (termino) {
    const patron = `%${termino}%`;
    condiciones.push('(IDGrupo LIKE ? OR Grupo LIKE ?)');
    parametros.push(patron, patron);
  }

  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const row = await db.getFirstAsync(
    `SELECT COUNT(*) AS total FROM grupos ${where}`,
    ...parametros
  );
  return row?.total ?? 0;
};


export const obtenerCapitulosPaginados = (db,limite = 50, offset = 0) => {
  return db.getAllSync(
    'SELECT * FROM grupos ORDER BY IDGrupo ASC LIMIT ? OFFSET ?',
    [limite, offset]
  );
};

export const obtenerCapitulosFiltrados = async (
  db,
  tablaId,
  limite = 50,
  offset = 0,
  busqueda
) => {
  const filtro = await db.getFirstAsync(
    'SELECT * FROM filtros WHERE tabla_id = ? ORDER BY id DESC LIMIT 1',
    tablaId
  );
  const condiciones = [];
  const parametros = [];
  if (filtro?.valor && filtro.campo === 'grupos.IDSobreGrupo') {
    condiciones.push('grupos.IDSobreGrupo LIKE ?');
    parametros.push(`${filtro.valor}%`);
  }

  const termino = busqueda === undefined
    ? (filtro?.valor && filtro.campo !== 'grupos.IDSobreGrupo' ? filtro.valor : '')
    : busqueda.trim();
  if (termino) {
    const patron = `%${termino}%`;
    condiciones.push('(grupos.Grupo LIKE ? OR grupos.IDGrupo LIKE ?)');
    parametros.push(patron, patron);
  }

  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  return db.getAllAsync(
    `SELECT grupos.*, sobregrupos.SobreGrupo
     FROM grupos
     LEFT JOIN sobregrupos ON sobregrupos.IDSobreGrupo = grupos.IDSobreGrupo
     ${where}
     ORDER BY grupos.IDGrupo ASC LIMIT ? OFFSET ?`,
    ...parametros,
    limite,
    offset
  );
  };


  //SUBCAPITULOS

  // Contar total filtrado (útil para saber si hay más páginas)
export const contarSubCapitulosFiltrados = async (db, tablaId, busqueda) => {
  const filtro = await db.getFirstAsync(
    'SELECT * FROM filtros WHERE tabla_id = ? ORDER BY id DESC LIMIT 1',
    tablaId
  );
  const condiciones = [];
  const parametros = [];
  if (filtro?.valor && filtro.campo === 'subgrupos.IDGrupo') {
    condiciones.push('subgrupos.IDGrupo LIKE ?');
    parametros.push(`${filtro.valor}%`);
  }

  const termino = busqueda === undefined
    ? (filtro?.valor && filtro.campo !== 'subgrupos.IDGrupo' ? filtro.valor : '')
    : busqueda.trim();
  if (termino) {
    const patron = `%${termino}%`;
    condiciones.push('(subgrupos.IDSubGrupo LIKE ? OR subgrupos.SubGrupo LIKE ?)');
    parametros.push(patron, patron);
  }

  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  const row = await db.getFirstAsync(
    `SELECT COUNT(*) AS total FROM subgrupos ${where}`,
    ...parametros
  );
  return row?.total ?? 0;
};


export const obtenerSubCapitulosPaginados = (db,limite = 50, offset = 0) => {
  return db.getAllSync(
    'SELECT * FROM subgrupos ORDER BY IDSubGrupo ASC LIMIT ? OFFSET ?',
    [limite, offset]
  );
};

export const obtenerSubCapitulosFiltrados = async (
  db,
  tablaId,
  limite = 50,
  offset = 0,
  busqueda
) => {
  const filtro = await db.getFirstAsync(
    'SELECT * FROM filtros WHERE tabla_id = ? ORDER BY id DESC LIMIT 1',
    tablaId
  );
  const condiciones = [];
  const parametros = [];
  if (filtro?.valor && filtro.campo === 'subgrupos.IDGrupo') {
    condiciones.push('subgrupos.IDGrupo LIKE ?');
    parametros.push(`${filtro.valor}%`);
  }

  const termino = busqueda === undefined
    ? (filtro?.valor && filtro.campo !== 'subgrupos.IDGrupo' ? filtro.valor : '')
    : busqueda.trim();
  if (termino) {
    const patron = `%${termino}%`;
    condiciones.push('(subgrupos.SubGrupo LIKE ? OR subgrupos.IDSubGrupo LIKE ?)');
    parametros.push(patron, patron);
  }

  const where = condiciones.length ? `WHERE ${condiciones.join(' AND ')}` : '';
  return db.getAllAsync(
    `SELECT subgrupos.*, grupos.Grupo, sobregrupos.SobreGrupo
     FROM subgrupos
     LEFT JOIN grupos ON grupos.IDGrupo = subgrupos.IDGrupo
     LEFT JOIN sobregrupos ON sobregrupos.IDSobreGrupo = grupos.IDSobreGrupo
     ${where}
     ORDER BY subgrupos.IDSubGrupo ASC LIMIT ? OFFSET ?`,
    ...parametros,
    limite,
    offset
  );
  };

//OBRAS

const columnasObra = [
  ['codigo', 'TEXT'],
  ['identidad', "TEXT NOT NULL DEFAULT 'obra'"],
  ['cantidadfisica', 'REAL NOT NULL DEFAULT 1'],
  ['p100utilidades', 'REAL NOT NULL DEFAULT 15'],
  ['p100impuestos', 'REAL NOT NULL DEFAULT 10'],
  ['p100vacaciones', 'REAL NOT NULL DEFAULT 9.09'],
  ['p100contribuciones', 'REAL NOT NULL DEFAULT 14'],
  ['p100gastos', 'REAL NOT NULL DEFAULT 1'],
  ['p100gastosgeneralesadministracion', 'REAL NOT NULL DEFAULT 0'],
  ['p100impuestosft', 'REAL NOT NULL DEFAULT 5'],
  ['p100osde', 'REAL NOT NULL DEFAULT 0'],
  ['contribucionespecial', 'REAL NOT NULL DEFAULT 0'],
  ['argumentacion', 'TEXT'],
  ['precio', 'REAL NOT NULL DEFAULT 0'],
  ['elaboradopor_id', 'INTEGER'],
  ['aprobadopor_id', 'INTEGER'],
  ['actividadtipo_id', 'INTEGER'],
  ['user_id', 'INTEGER NOT NULL DEFAULT 1'],
  ['perfilsalarial_id', 'INTEGER'],
];

const tablasObraAnteriores = [
  ['servicios', 'obras'],
  ['serviciopartidas', 'obrapartidas'],
  ['serviciosubpartidas', 'obrasubpartidas'],
  ['serviciorhumanos', 'obrarhumanos'],
  ['servicioequipos', 'obraequipos'],
  ['servicioinsumos', 'obrainsumos'],
  ['tempservicioinsumos', 'tempobrainsumos'],
];

const columnasObraAnteriores = [
  ['obras', 'servicio', 'obra'],
  ['generales', 'servicio_activo', 'obra_activa'],
  ['listadodecantidades', 'servicio_id', 'obra_id'],
  ['obrapartidas', 'servicio_id', 'obra_id'],
  ['obrasubpartidas', 'servicio_id', 'obra_id'],
  ['obrarhumanos', 'servicio_id', 'obra_id'],
  ['obraequipos', 'servicio_id', 'obra_id'],
  ['obrainsumos', 'servicio_id', 'obra_id'],
  ['tempobrainsumos', 'servicio_id', 'obra_id'],
  ['cronogramas', 'serviciorhumano_id', 'obrarhumano_id'],
];

export const migrarObras = async (db) => {
  await db.withTransactionAsync(async () => {
    for (const [tablaAnterior, tablaNueva] of tablasObraAnteriores) {
      const anterior = await db.getFirstAsync(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
        tablaAnterior
      );
      const nueva = await db.getFirstAsync(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
        tablaNueva
      );

      if (anterior && nueva) {
        throw new Error(`Existen las tablas ${tablaAnterior} y ${tablaNueva}; no se puede migrar sin riesgo de pérdida de datos.`);
      }
      if (anterior) {
        await db.execAsync(`ALTER TABLE ${tablaAnterior} RENAME TO ${tablaNueva}`);
      }
    }

    const tablaObras = await db.getFirstAsync(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'obras'"
    );
    if (!tablaObras) {
      throw new Error('No existe la tabla obras en la base de datos.');
    }

    for (const [tabla, nombreAnterior, nombreNuevo] of columnasObraAnteriores) {
      const tablaExiste = await db.getFirstAsync(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
        tabla
      );
      if (!tablaExiste) continue;

      const columnas = await db.getAllAsync(`PRAGMA table_info(${tabla})`);
      const nombres = new Set(columnas.map(({ name }) => name));
      if (nombres.has(nombreAnterior) && nombres.has(nombreNuevo)) {
        throw new Error(`La tabla ${tabla} contiene las columnas ${nombreAnterior} y ${nombreNuevo}; no se puede migrar sin riesgo de pérdida de datos.`);
      }
      if (nombres.has(nombreAnterior)) {
        await db.execAsync(
          `ALTER TABLE ${tabla} RENAME COLUMN ${nombreAnterior} TO ${nombreNuevo}`
        );
      }
    }

const columnasExistentes = await db.getAllAsync('PRAGMA table_info(obras)');
    const nombresExistentes = new Set(columnasExistentes.map(({ name }) => name));
    const columnasPendientes = columnasObra.filter(([nombre]) => !nombresExistentes.has(nombre));
    for (const [nombre, tipo] of columnasPendientes) {
      await db.execAsync(`ALTER TABLE obras ADD COLUMN ${nombre} ${tipo}`);
    }

    // Crear tabla perfilsalarial si no existe
    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS perfilsalarial (
        IDPerfilSalarial INTEGER PRIMARY KEY,
        PerfilSalarial TEXT,
        Incremento REAL,
        AplicarPagosAdicionales INTEGER,
        Activo INTEGER
      )
    `);
    // Insertar datos por defecto si la tabla está vacía
    const count = await db.getFirstAsync('SELECT COUNT(*) as total FROM perfilsalarial');
    if (!count || count.total === 0) {
      const rows = [
        [0, 'SIN INCREMENTO DE LA TARIFA SALARIAL VIGENTE', 1, 1, 1],
        [1, 'INCREMENTO DE HASTA 1.5 VEZ LA TARIFA SALARIAL', 1.5, 1, 1],
        [2, 'INCREMENTO DE HASTA 2 VECES LA TARIFA SALARIAL', 2, 1, 1],
        [3, 'INCREMENTO DE HASTA 2.5 VECES LA TARIFA SALARIAL', 2.5, 1, 1],
        [4, 'INCREMENTO DE HASTA 3 VECES LA TARIFA SALARIAL', 3, 1, 1],
        [5, 'INCREMENTO DE HASTA 4 VECES LA TARIFA SALARIAL', 4, 1, 1],
        [6, 'INCREMENTO MÁXIMO DE 5 VECES LA TARIFA SALARIAL', 5, 1, 1],
      ];
      for (const r of rows) {
        await db.runAsync(
          'INSERT OR IGNORE INTO perfilsalarial (IDPerfilSalarial, PerfilSalarial, Incremento, AplicarPagosAdicionales, Activo) VALUES (?,?,?,?,?)',
          r[0], r[1], r[2], r[3], r[4]
        );
      }
    }
    const tablaListadodecantidades = await db.getFirstAsync(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'listadodecantidades'"
    );
    if (tablaListadodecantidades) {
      const columnasListadode = await db.getAllAsync('PRAGMA table_info(listadodecantidades)');
      const nombresListadode = new Set(columnasListadode.map(({ name }) => name));
      if (!nombresListadode.has('orden')) {
        await db.execAsync('ALTER TABLE listadodecantidades ADD COLUMN orden INTEGER DEFAULT 0');
      }
      if (!nombresListadode.has('desglozado')) {
        await db.execAsync('ALTER TABLE listadodecantidades ADD COLUMN desglozado INTEGER DEFAULT 0');
      }
      if (!nombresListadode.has('desglozado_padre_id')) {
        await db.execAsync('ALTER TABLE listadodecantidades ADD COLUMN desglozado_padre_id INTEGER');
      }
    }

    await db.execAsync(`
      CREATE TABLE IF NOT EXISTS obra_objetosdeobras (
        obra_id INTEGER NOT NULL,
        objetodeobra_id INTEGER NOT NULL,
        cantidad REAL NOT NULL DEFAULT 1,
        um TEXT NOT NULL DEFAULT 'u',
        PRIMARY KEY (obra_id, objetodeobra_id)
      )
    `);
    if (tablaListadodecantidades) {
      await db.runAsync(`
        INSERT OR IGNORE INTO obra_objetosdeobras
          (obra_id, objetodeobra_id, cantidad, um)
        SELECT DISTINCT
          listadodecantidades.obra_id,
          listadodecantidades.objetodeobra_id,
          1,
          'u'
        FROM listadodecantidades
        INNER JOIN objetosdeobras
          ON objetosdeobras.id = listadodecantidades.objetodeobra_id
      `);
    }

    const tablaRecursos = await db.getFirstAsync(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'recursos'"
    );
    if (!tablaRecursos) {
      throw new Error('No existe la tabla recursos en la base de datos.');
    }
    const columnasRecursos = await db.getAllAsync('PRAGMA table_info(recursos)');
    if (!columnasRecursos.some(({ name }) => name.toLowerCase() === 'preciopropio')) {
      await db.execAsync(
        'ALTER TABLE recursos ADD COLUMN PrecioPropio INTEGER NOT NULL DEFAULT 0'
      );
    }

    await db.runAsync("UPDATE obras SET identidad = 'obra' WHERE identidad = 'servicio'");
    await db.runAsync("UPDATE filtros SET tabla_id = 'OB' WHERE tabla_id = 'SV'");
  });
};


export const obtenerObras = (db) => {
  return db.getAllAsync(
    `SELECT obras.*, generales.obra_activa
    FROM obras 
    LEFT JOIN generales ON generales.obra_activa = obras.id
    ORDER BY obras.obra
    `);
};

export const obtenerObraActiva = (db) => {
  return db.getFirstAsync(
    `SELECT obras.*
    FROM obras
    INNER JOIN generales ON generales.obra_activa = obras.id
    ORDER BY generales.id
    LIMIT 1
    `);
};

export const establecerObraActiva = (db, obra_id) => {
  return db.runAsync(
    `UPDATE generales SET 
      obra_activa=?
      `,
    [obra_id]
  );
}

// Contar total filtrado (útil para saber si hay más páginas)
export const contarObrasFiltradas = async (db, tablaId, busqueda) => {
  const filtro = typeof busqueda === 'string'
    ? null
    : await db.getFirstAsync(
      'SELECT * FROM filtros WHERE tabla_id = ? ORDER BY id DESC LIMIT 1',
      tablaId
    );
  const termino = typeof busqueda === 'string'
    ? busqueda.trim()
    : String(filtro?.valor ?? '').trim();

  if (!termino) {
    const row = await db.getFirstAsync('SELECT COUNT(*) as total FROM obras');
    return row?.total ?? 0;
  }

  const patron = `%${termino}%`;
  const row = await db.getFirstAsync(
    `SELECT COUNT(*) AS total
     FROM obras
     LEFT JOIN clientes ON clientes.id = obras.cliente_id
     WHERE obras.obra LIKE ?
        OR obras.codigo LIKE ?
        OR clientes.cliente LIKE ?`,
    patron,
    patron,
    patron
  );
  return row?.total ?? 0;
};


export const obtenerObrasFiltradas = async (db, tablaId, limite = 50, offset = 0, busqueda) => {
  const filtro = typeof busqueda === 'string'
    ? null
    : await db.getFirstAsync(
      'SELECT * FROM filtros WHERE tabla_id = ? ORDER BY id DESC LIMIT 1',
      tablaId
    );
  const termino = typeof busqueda === 'string'
    ? busqueda.trim()
    : String(filtro?.valor ?? '').trim();
  const consultaBase = `
    SELECT obras.*, generales.obra_activa,
           clientes.cliente,
           perfilsalarial.Incremento,
           COALESCE(cantidades.objetos, 0) AS objetos_asignados,
           COALESCE(cantidades.renglones, 0) AS renglones_asignados,
           COALESCE(cantidades.precio, 0) AS precio_asignado
    FROM obras
    LEFT JOIN generales ON generales.obra_activa = obras.id
    LEFT JOIN clientes ON clientes.id = obras.cliente_id
    LEFT JOIN perfilsalarial ON perfilsalarial.IDPerfilsalarial = obras.perfilsalarial_id
    LEFT JOIN (
      SELECT
        objetosPorObra.obra_id,
        COUNT(DISTINCT objetosPorObra.objetodeobra_id) AS objetos,
        COUNT(listadodecantidades.id) AS renglones,
        COALESCE(SUM(
          COALESCE(listadodecantidades.cantidad, 0) *
          CASE
            WHEN NULLIF(TRIM(COALESCE(listadodecantidades.IDRecurso, '')), '') IS NOT NULL
              THEN COALESCE(listadodecantidades.precioRecurso, listadodecantidades.precio, 0)
            ELSE COALESCE(listadodecantidades.precio, 0)
          END *
          COALESCE(obra_objetosdeobras.cantidad, 1)
        ), 0) AS precio
      FROM (
        SELECT obra_id, objetodeobra_id FROM listadodecantidades
        UNION
        SELECT obra_id, objetodeobra_id FROM obra_objetosdeobras
      ) objetosPorObra
      LEFT JOIN listadodecantidades
        ON listadodecantidades.obra_id = objetosPorObra.obra_id
       AND listadodecantidades.objetodeobra_id = objetosPorObra.objetodeobra_id
      LEFT JOIN obra_objetosdeobras
        ON obra_objetosdeobras.obra_id = objetosPorObra.obra_id
       AND obra_objetosdeobras.objetodeobra_id = objetosPorObra.objetodeobra_id
      GROUP BY objetosPorObra.obra_id
    ) cantidades ON cantidades.obra_id = obras.id
  `;
  
    if (!termino) {
      return db.getAllAsync(
        `${consultaBase}
         ORDER BY obras.obra ASC LIMIT ? OFFSET ?`,
        limite,
        offset
      );
    }
  
    
    
  
    const patron = `%${termino}%`;
    return db.getAllAsync(
      `${consultaBase}
       WHERE obras.obra LIKE ?
          OR obras.codigo LIKE ?
          OR clientes.cliente LIKE ?
       ORDER BY obras.obra ASC LIMIT ? OFFSET ?`,
      patron,
      patron,
      patron,
      limite,
      offset
    );
  };

  const obtenerCostosDirectosParaAsignacion = async (
    db,
    obraId,
    IDRVariante,
    IDRecurso,
    incrementoAplicado
  ) => {
    let incremento;
    if (incrementoAplicado === undefined) {
      const perfil = await db.getFirstAsync(
        `SELECT COALESCE(perfilsalarial.Incremento, 1) AS Incremento
         FROM obras
         LEFT JOIN perfilsalarial
           ON perfilsalarial.IDPerfilSalarial = obras.perfilsalarial_id
         WHERE obras.id = ?`,
        obraId
      );
      incremento = Number(perfil?.Incremento ?? 1);
    } else {
      incremento = Number(incrementoAplicado);
    }
    if (!Number.isFinite(incremento)) {
      throw new Error(`El incremento salarial de la obra ${obraId} no es válido.`);
    }

    let CDMateriales = 0;
    let CDManoObra = 0;
    let CDUsoEquipos = 0;
    let peso = 0;

    if (IDRecurso) {
      const recurso = await db.getFirstAsync(
        'SELECT Tipo, Precio, Peso FROM recursos WHERE IDRecurso = ?',
        IDRecurso
      );
      if (!recurso) {
        throw new Error(`No se encontró el recurso ${IDRecurso} para calcular sus costos.`);
      }

      const tipo = String(recurso.Tipo ?? '').toUpperCase();
      if (tipo === 'S' || tipo === 'J') {
        const componentes = await db.getAllAsync(
          `SELECT rc.Tipo, SUM(rc.Precio * c.Norma) AS Subtotal
           FROM crecursos c
           LEFT JOIN recursos rc ON rc.IDRecurso = c.IDRecurso
           WHERE c.IDRecursoNorma = ?
           GROUP BY rc.Tipo`,
          IDRecurso
        );
        for (const componente of componentes) {
          const subtotal = Number(componente.Subtotal ?? 0);
          if (!Number.isFinite(subtotal)) {
            throw new Error(`El recurso ${IDRecurso} contiene un costo no válido.`);
          }
          switch (String(componente.Tipo ?? '')) {
            case '1':
              CDMateriales += subtotal;
              break;
            case '2':
              CDManoObra += subtotal;
              break;
            case '3':
              CDUsoEquipos += subtotal;
              break;
            default:
              break;
          }
        }
      } else {
        const precioRecurso = Number(recurso.Precio ?? 0);
        if (!Number.isFinite(precioRecurso)) {
          throw new Error(`El precio del recurso ${IDRecurso} no es válido.`);
        }
        if (tipo === '1') CDMateriales = precioRecurso;
        else if (tipo === '2' || tipo === 'N') CDManoObra = precioRecurso;
        else if (tipo === '3' || tipo === 'E') CDUsoEquipos = precioRecurso;
        else throw new Error(`El tipo de recurso ${tipo || '(vacío)'} no es compatible.`);
      }

      //solo se deben usar los CDUsoEquipos de los Renglones Constructivos, no de los Suministros.
      //CDUsoEquipos = 0;

      peso = Number(recurso.Peso ?? 0);
      if (!Number.isFinite(peso)) {
        throw new Error(`El peso del recurso ${IDRecurso} no es válido.`);
      }
    } else {
      const renglon = await db.getFirstAsync(
        `SELECT CDMateriales, CDManoObra, CDUsoEquipos
         FROM rvariantes
         WHERE IDRVariante = ?`,
        IDRVariante
      );
      if (!renglon) {
        throw new Error(`No se encontró el renglón ${IDRVariante} para calcular sus costos.`);
      }

      CDMateriales = Number(renglon.CDMateriales ?? 0);
      CDManoObra = Number(renglon.CDManoObra ?? 0);
      CDUsoEquipos = Number(renglon.CDUsoEquipos ?? 0);
      if (![CDMateriales, CDManoObra, CDUsoEquipos].every(Number.isFinite)) {
        throw new Error(`El renglón ${IDRVariante} contiene costos no válidos.`);
      }

      const resultadoPeso = await db.getFirstAsync(
        `SELECT COALESCE(
                  SUM(COALESCE(crvariantes.Norma, 0) * COALESCE(recursos.Peso, 0)),
                  0
                ) AS peso
         FROM crvariantes
         INNER JOIN recursos ON recursos.IDRecurso = crvariantes.IDRecurso
         WHERE crvariantes.IDRVariante = ?`,
        IDRVariante
      );
      peso = Number(resultadoPeso?.peso ?? 0);
      if (!Number.isFinite(peso)) {
        throw new Error(`No se pudo calcular el peso del renglón ${IDRVariante}.`);
      }
    }

    return {
      CDMateriales,
      CDManoObra,
      CDUsoEquipos,
      CDMOEquipos: CDManoObra * incremento + CDUsoEquipos,
      peso,
    };
  };

export const calcularPrecioUnitarioParaObra = async (
  db,
  obraId,
  IDRVariante,
  IDRecurso,
  conMateriales
) => {
  const costos = await obtenerCostosDirectosParaAsignacion(
    db,
    obraId,
    IDRVariante,
    IDRecurso
  );
  const precio =
    costos.CDMOEquipos +
    (Number(conMateriales) === 1 ? costos.CDMateriales : 0);
  if (!Number.isFinite(precio)) {
    throw new Error(`No se pudo calcular un precio válido para la obra ${obraId}.`);
  }
  return precio;
};

export const obtenerIncrementoPerfilSalarial = async (db, perfilId) => {
  if (perfilId == null || String(perfilId).trim() === '') return 1;

  const perfil = await db.getFirstAsync(
    'SELECT Incremento FROM perfilsalarial WHERE IDPerfilSalarial = ?',
    Number(perfilId)
  );
  if (!perfil) {
    throw new Error(`No se encontró el perfil salarial ${perfilId}.`);
  }

  const incremento = Number(perfil.Incremento ?? 1);
  if (!Number.isFinite(incremento)) {
    throw new Error(`El incremento del perfil salarial ${perfilId} no es válido.`);
  }
  if (incremento < 0) {
    throw new Error(`El incremento del perfil salarial ${perfilId} no puede ser negativo.`);
  }
  return incremento;
};

/*
export const actualizarImportesPartidasDesdeListado = async (db, obraId) => {
  const detallesExistentes = await db.getFirstAsync(
    'SELECT COUNT(*) AS total FROM partidaDetalles WHERE IDObra = ?',
    obraId
  );
  if (!detallesExistentes?.total) {
    await insertarDetallesPartidaPlantilla(db, obraId);
  }

  const perfilObra = await db.getFirstAsync(
    `SELECT COALESCE(perfilsalarial.Incremento, 1) AS Incremento
     FROM obras
     LEFT JOIN perfilsalarial
       ON perfilsalarial.IDPerfilSalarial = obras.perfilsalarial_id
     WHERE obras.id = ?`,
    obraId
  );
  if (!perfilObra) {
    throw new Error(`No se encontró la obra ${obraId} para actualizar sus partidas.`);
  }

  const incremento = Number(perfilObra.Incremento ?? 1);
  if (!Number.isFinite(incremento)) {
    throw new Error(`El incremento salarial de la obra ${obraId} no es válido.`);
  }

  const costos = await db.getFirstAsync(
    `SELECT
       COALESCE(SUM(
         CASE WHEN COALESCE(cm, 0) = 1
           THEN COALESCE(CDMateriales, 0) * COALESCE(cantidad, 0)
           ELSE 0
         END
       ), 0) AS importeMateriales,
       COALESCE(SUM(COALESCE(CDManoObra, 0) * COALESCE(cantidad, 0)), 0)
         AS importeManoObra,
       COALESCE(SUM(COALESCE(CDUsoEquipos, 0) * COALESCE(cantidad, 0)), 0)
         AS importeEquipos
     FROM listadodecantidades
     WHERE obra_id = ?`,
    obraId
  );

  const importesPorFila = new Map([
    ['1.1', Number(costos?.importeMateriales ?? 0)],
    ['2.1', Number(costos?.importeManoObra ?? 0) * incremento],
    ['3.1', Number(costos?.importeEquipos ?? 0)],
  ]);
  for (const [fila, importe] of importesPorFila) {
    if (!Number.isFinite(importe)) {
      throw new Error(`No se pudo calcular un importe válido para la fila ${fila}.`);
    }
  }

  const filas = await db.getAllAsync(
    `SELECT rowid AS detalleId, IDPresupuesto, Fila, Importe
     FROM partidaDetalles
     WHERE IDObra = ?
     ORDER BY IDPresupuesto, Fila`,
    obraId
  );
  const presupuestos = new Map();
  for (const fila of filas) {
    const presupuestoId = String(fila.IDPresupuesto);
    if (!presupuestos.has(presupuestoId)) presupuestos.set(presupuestoId, []);
    presupuestos.get(presupuestoId).push(fila);
  }

  const leerImporte = (fila) => {
    const valor = String(fila.Importe ?? '').trim();
    if (!valor || valor.toUpperCase() === 'NULL') return null;
    const importe = Number(valor.replace(',', '.'));
    if (!Number.isFinite(importe)) {
      throw new Error(
        `El importe de la fila ${fila.Fila} no es numérico y no puede actualizarse.`
      );
    }
    return importe;
  };

  for (const filasPresupuesto of presupuestos.values()) {
    const filasPorNumero = new Map(
      filasPresupuesto.map((fila) => [String(fila.Fila ?? '').trim(), fila])
    );
    const padres = new Set();

    for (const [numeroFila, importe] of importesPorFila) {
      const detalle = filasPorNumero.get(numeroFila);
      if (detalle) {
        const resultado = await db.runAsync(
          `UPDATE partidaDetalles
           SET Importe = ?
           WHERE rowid = ? AND IDObra = ? AND IDPresupuesto = ?`,
          importe.toFixed(2),
          detalle.detalleId,
          obraId,
          detalle.IDPresupuesto
        );
        if (resultado.changes !== 1) {
          throw new Error(`No se pudo actualizar el importe de la fila ${numeroFila}.`);
        }
        detalle.Importe = importe.toFixed(2);
      }

      let filaActual = numeroFila;
      let separador = filaActual.lastIndexOf('.');
      while (separador > 0) {
        filaActual = filaActual.slice(0, separador);
        if (filasPorNumero.has(filaActual)) padres.add(filaActual);
        separador = filaActual.lastIndexOf('.');
      }
    }

    const padresOrdenados = [...padres].sort(
      (a, b) => b.split('.').length - a.split('.').length
    );
    for (const filaPadre of padresOrdenados) {
      const hijos = filasPresupuesto.filter((fila) => {
        const numeroFila = String(fila.Fila ?? '').trim();
        const separador = numeroFila.lastIndexOf('.');
        return separador > 0 && numeroFila.slice(0, separador) === filaPadre;
      });
      if (hijos.length === 0) continue;

      let total = 0;
      let tieneImportes = false;
      for (const hijo of hijos) {
        const importe = leerImporte(hijo);
        if (importe === null) continue;
        total += importe;
        tieneImportes = true;
      }

      const importeActualizado = tieneImportes ? total.toFixed(2) : 'NULL';
      const detallePadre = filasPorNumero.get(filaPadre);
      const resultado = await db.runAsync(
        `UPDATE partidaDetalles
         SET Importe = ?
         WHERE rowid = ? AND IDObra = ? AND IDPresupuesto = ?`,
        importeActualizado,
        detallePadre.detalleId,
        obraId,
        detallePadre.IDPresupuesto
      );
      if (resultado.changes !== 1) {
        throw new Error(`No se pudo recalcular el importe de la fila ${filaPadre}.`);
      }
      detallePadre.Importe = importeActualizado;
    }
  }

  return {
    importeMateriales: importesPorFila.get('1.1'),
    importeManoObra: importesPorFila.get('2.1'),
    importeEquipos: importesPorFila.get('3.1'),
  };
};
*/

const actualizarValorPartidaDetalles = async (db, obraId, fila, importe) => {

}


/*
export const actualizarImportesPartidasDesdeListado = async (db, obraId) => {
  const detallesExistentes = await db.getFirstAsync(
    'SELECT COUNT(*) AS total FROM partidaDetalles WHERE IDObra = ?',
    obraId
  );
  if (!detallesExistentes?.total) {
    await insertarDetallesPartidaPlantilla(db, obraId);
  }

  const perfilObra = await db.getFirstAsync(
    `SELECT COALESCE(perfilsalarial.Incremento, 1) AS Incremento, obras.p100utilidades
     FROM obras
     LEFT JOIN perfilsalarial
       ON perfilsalarial.IDPerfilSalarial = obras.perfilsalarial_id
     WHERE obras.id = ?`,
    obraId
  );
  if (!perfilObra) {
    throw new Error(`No se encontró la obra ${obraId} para actualizar sus partidas.`);
  }

  const incremento = Number(perfilObra.Incremento ?? 1);
  if (!Number.isFinite(incremento)) {
    throw new Error(`El incremento salarial de la obra ${obraId} no es válido.`);
  }

  const costos = await db.getFirstAsync(
    `SELECT
       COALESCE(SUM(
         CASE WHEN COALESCE(cm, 0) = 1
           THEN COALESCE(CDMateriales, 0) * COALESCE(cantidad, 0)
           ELSE 0
         END
       ), 0) AS importeMateriales,
       COALESCE(SUM(COALESCE(CDManoObra, 0) * COALESCE(cantidad, 0)), 0)
         AS importeManoObra,
       COALESCE(SUM(COALESCE(CDUsoEquipos, 0) * COALESCE(cantidad, 0)), 0)
         AS importeEquipos
     FROM listadodecantidades
     WHERE obra_id = ?`,
    obraId
  );

  const importesPorFila = new Map([
    ['1.1', Number(costos?.importeMateriales ?? 0)],
    ['2.1', Number(costos?.importeManoObra ?? 0) * incremento],
    ['3.1', Number(costos?.importeEquipos ?? 0)],
  ]);
  
  const fila1_1 = Number(costos?.importeMateriales ?? 0);             // Materiales Entregados porel Constructor
  const fila2_1 = Number(costos?.importeManoObra ?? 0) * incremento;  // Mano de Obra del presupuesto por Renglón Constructivo
  const fila3_1 = Number(costos?.importeEquipos ?? 0);                // Uso de Equipos
  
  for (const [fila, importe] of importesPorFila) {
    if (!Number.isFinite(importe)) {
      throw new Error(`No se pudo calcular un importe válido para la fila ${fila}.`);
    }
  }

  //buscar los Materiales entregados por el inversionista 1.2 para restarlo de 1.- Materias Primas y Materiales
  const fila1_2 = await db.getFirstAsync(
    `SELECT Importe
     FROM partidaDetalles
     WHERE IDObra = ?
     AND Fila = ? `,
    [obraId, '1.2']
  );

  //Actualizar 1.- Materias Primas y Materiales
  const fila1 = Number(fila1_1 || 0) + Number(fila1_2?.Importe || 0);
  await db.runAsync(
    `UPDATE partidaDetalles
      SET Importe = ?
      WHERE Fila = ? AND IDObra = ?`,
    [fila1,
    '1',
    obraId]
  );

  //Actualizar 1.1.- Materiales Entregados porel Constructor  
  await db.runAsync(
    `UPDATE partidaDetalles
      SET Importe = ?
      WHERE Fila = ? AND IDObra = ?`,
    [fila1_1,
    '1.1',
    obraId]
  );

  

  //buscar los Pagos adicionales 2.2 para sumarlo a 2.- Mano de Obra
  const fila2_2 = await db.getFirstAsync(
    `SELECT Importe
     FROM partidaDetalles
     WHERE IDObra = ?
     AND Fila = ? `,
    [obraId, '2.2']
  );
 
  //Actualizar 2.- Mano de Obra
  const fila2 = Number(fila2_1 || 0) + Number(fila2_2?.Importe || 0);
  console.log('Fila 2: ', fila2_1, fila2_2?.Importe || 0, fila2);
  await db.runAsync(
    `UPDATE partidaDetalles
      SET Importe = ?
      WHERE Fila = ? AND IDObra = ?`,
    [fila2,
    '2',
    obraId]
  );

   //Actualizar 2.1.- Mano de obra del presupuesto por renglón constructivo  
  await db.runAsync(
    `UPDATE partidaDetalles
      SET Importe = ?
      WHERE Fila = ? AND IDObra = ?`,
    [fila2_1,
    '2.1',
    obraId]
  );


  //3.- Uso de Equipos
  const fila3 = Number(fila3_1 || 0);

  //Actualizar 3.- Uso de Equipos 
  await db.runAsync(
    `UPDATE partidaDetalles
      SET Importe = ?
      WHERE Fila = ? AND IDObra = ?`,
    [fila3,
    '3',
    obraId]
  );

  //Calcular el punto 5.- Costo Directo de Producción porque el 4 ya debe estar
  const fila4 = await db.getFirstAsync(
    `SELECT Importe
     FROM partidaDetalles
     WHERE IDObra = ?
     AND Fila = ? `,
    [obraId, '4']
  );

  //Actualizar 5.- Costo Directo de Producción
  const fila5 = Number(fila1 || 0) + Number(fila2?.Importe || 0) + Number(fila3_1 || 0) + Number(fila4?.Importe || 0);
  await db.runAsync(
    `UPDATE partidaDetalles
      SET Importe = ?
      WHERE Fila = ? AND IDObra = ?`,
    [fila5,
    '5',
    obraId]
  );

  //Verificar si no hay que hacer Prorrateo de la Fila 6

  //Calcular el punto 7.- Total de Costos de Producción de Obra porque el 6.- Gastos asociados a la Producción ya debe estar
  const fila6 = await db.getFirstAsync(
    `SELECT Importe
     FROM partidaDetalles
     WHERE IDObra = ?
     AND Fila = ? `,
    [obraId, '6']
  );

  //Actualizar 7.- Total de Costos de Producción de Obra
  const fila7 = Number(fila5 || 0) + Number(fila6?.Importe || 0); 
  await db.runAsync(
    `UPDATE partidaDetalles
      SET Importe = ?
      WHERE Fila = ? AND IDObra = ?`,
    [fila7,
    '7',
    obraId]
  );

  //Calcular el punto 9.- Gastos Indirectos que es la suma de 6 + 8
  const fila8 = await db.getFirstAsync(
    `SELECT Importe
     FROM partidaDetalles
     WHERE IDObra = ?
     AND Fila = ? `,
    [obraId, '8']
  );

  //Actualizar 9.- Gastos Indirectos
  const fila9 = Number(fila6?.Importe || 0) + Number(fila8?.Importe || 0); 
  await db.runAsync(
    `UPDATE partidaDetalles
      SET Importe = ?
      WHERE Fila = ? AND IDObra = ?`,
    fila9,
    '9',
    obraId
  );


  //Calcular suma de filas 10, 11, 12 y 13
  const filas_10_11_12_13 = await db.getFirstAsync(
    `SELECT SUM(Importe)
     FROM partidaDetalles
     WHERE IDObra = ?
     AND (Fila = ? OR Fila = ? OR Fila = ? OR Fila = ?)`,
    [obraId, '10','11','12','13']
  );

  //Actualizar 14.- Total de Gastos de la Obra
  const fila14 = Number(fila8.Importe || 0) + Number(filas_10_11_12_13?.Importe || 0) ; 
  await db.runAsync(
    `UPDATE partidaDetalles
      SET Importe = ?
      WHERE Fila = ? AND IDObra = ?`,
    [fila14,
    '14',
    obraId]
  );

  //Actualizar 15.- Total de Costos y Gastos
  const fila15 = Number(fila5 || 0) + Number(fila9 || 0) + Number(filas_10_11_12_13?.Importe || 0); 
  await db.runAsync(
    `UPDATE partidaDetalles
      SET Importe = ?
      WHERE Fila = ? AND IDObra = ?`,
    [fila15,
    '15',
    obraId]
  );

  // Buscar % de Utilidad
  const p100utilidades = Number(perfilObra.p100utilidades ?? 1);
  //Actualizar 16.- Total de Costos y Gastos
  const fila16 = ( Number(fila2?.Importe || 0) + Number(fila3?.Importe || 0) + Number(fila4?.Importe || 0) + Number(fila6?.Importe || 0) ) * p100utilidades / 100; 
  await db.runAsync(
    `UPDATE partidaDetalles
      SET Importe = ?
      WHERE Fila = ? AND IDObra = ?`,
    [fila16,
    '16',
    obraId]
  );

 //Actualizar 17.- Precio del Servicio de Construcción y Montaje
  const fila17 = Number(fila15 || 0) + Number(fila16 || 0); 
  await db.runAsync(
    `UPDATE partidaDetalles
      SET Importe = ?
      WHERE Fila = ? AND IDObra = ?`,
    [fila17,
    '17',
    obraId]
  );

  //Actualizar 18.- A Cobrar
  const fila18 = Number(fila17 || 0) - Number(fila1_2 || 0); 
  await db.runAsync(
    `UPDATE partidaDetalles
      SET Importe = ?
      WHERE Fila = ? AND IDObra = ?`,
    [fila18,
    '18',
    obraId]
  );



  //Actualizar Precio de la Obra
  
  await db.runAsync(
    `UPDATE obras
      SET precio = ?
      WHERE id = ?`,
    [fila17, obraId]
  );


  const partidaDetalles = await db.getAllAsync(
    `SELECT * FROM partidaDetalles WHERE IDObra = ?`, obraId
  );

  console.log('partidaDetalles ', partidaDetalles);

  return {
    importeMateriales: importesPorFila.get('1.1'),
    importeManoObra: importesPorFila.get('2.1'),
    importeEquipos: importesPorFila.get('3.1'),
  };
};
*/
/*
export const actualizarImportesPartidasDesdeListado = async (db, obraId) => {
  const detallesExistentes = await db.getFirstAsync(
    'SELECT COUNT(*) AS total FROM partidaDetalles WHERE IDObra = ?',
    obraId
  );
  if (!detallesExistentes?.total) {
    await insertarDetallesPartidaPlantilla(db, obraId);
  }

  const perfilObra = await db.getFirstAsync(
    `SELECT COALESCE(perfilsalarial.Incremento, 1) AS Incremento, obras.p100utilidades
     FROM obras
     LEFT JOIN perfilsalarial
       ON perfilsalarial.IDPerfilSalarial = obras.perfilsalarial_id
     WHERE obras.id = ?`,
    obraId
  );
  if (!perfilObra) {
    throw new Error(`No se encontró la obra ${obraId} para actualizar sus partidas.`);
  }

  const incremento = Number(perfilObra.Incremento ?? 1);
  if (!Number.isFinite(incremento)) {
    throw new Error(`El incremento salarial de la obra ${obraId} no es válido.`);
  }

  const costos = await db.getFirstAsync(
    `SELECT
       COALESCE(SUM(
         CASE WHEN COALESCE(cm, 0) = 1
           THEN COALESCE(CDMateriales, 0) * COALESCE(cantidad, 0)
           ELSE 0
         END
       ), 0) AS importeMateriales,
       COALESCE(SUM(COALESCE(CDManoObra, 0) * COALESCE(cantidad, 0)), 0)
         AS importeManoObra,
       COALESCE(SUM(COALESCE(CDUsoEquipos, 0) * COALESCE(cantidad, 0)), 0)
         AS importeEquipos
     FROM listadodecantidades
     WHERE obra_id = ?`,
    obraId
  );

  // --- Valores calculados (números) ---
  const fila1_1 = Number(costos?.importeMateriales ?? 0);             // Materiales Entregados por el Constructor
  const fila2_1 = Number(costos?.importeManoObra ?? 0) * incremento;  // Mano de Obra del presupuesto por Renglón Constructivo
  const fila3_1 = Number(costos?.importeEquipos ?? 0);                // Uso de Equipos

  for (const [fila, importe] of [['1.1', fila1_1], ['2.1', fila2_1], ['3.1', fila3_1]]) {
    if (!Number.isFinite(importe)) {
      throw new Error(`No se pudo calcular un importe válido para la fila ${fila}.`);
    }
  }

  // --- Filas existentes en partidaDetalles (objetos {Importe}) ---
  const row1_2 = await db.getFirstAsync(
    `SELECT Importe FROM partidaDetalles WHERE IDObra = ? AND Fila = ?`,
    [obraId, '1.2']
  );
  const row2_2 = await db.getFirstAsync(
    `SELECT Importe FROM partidaDetalles WHERE IDObra = ? AND Fila = ?`,
    [obraId, '2.2']
  );
  const row4 = await db.getFirstAsync(
    `SELECT Importe FROM partidaDetalles WHERE IDObra = ? AND Fila = ?`,
    [obraId, '4']
  );
  const row6 = await db.getFirstAsync(
    `SELECT Importe FROM partidaDetalles WHERE IDObra = ? AND Fila = ?`,
    [obraId, '6']
  );
  const row8 = await db.getFirstAsync(
    `SELECT Importe FROM partidaDetalles WHERE IDObra = ? AND Fila = ?`,
    [obraId, '8']
  );
  const rows10_13 = await db.getFirstAsync(
    `SELECT SUM(Importe) AS Importe
     FROM partidaDetalles
     WHERE IDObra = ? AND Fila IN ('10','11','12','13')`,
    obraId
  );

  const importe1_2 = Number(row1_2?.Importe ?? 0);
  const importe2_2 = Number(row2_2?.Importe ?? 0);
  const importe4   = Number(row4?.Importe ?? 0);
  const importe6   = Number(row6?.Importe ?? 0);
  const importe8   = Number(row8?.Importe ?? 0);
  const importe10_13 = Number(rows10_13?.Importe ?? 0);

  // --- Fila 1.- Materias Primas y Materiales ---
  const fila1 = fila1_1 + importe1_2;
  await db.runAsync(
    `UPDATE partidaDetalles SET Importe = ? WHERE Fila = ? AND IDObra = ?`,
    [fila1, '1', obraId]
  );

  // --- Fila 1.1.- Materiales Entregados por el Constructor ---
  await db.runAsync(
    `UPDATE partidaDetalles SET Importe = ? WHERE Fila = ? AND IDObra = ?`,
    [fila1_1, '1.1', obraId]
  );

  // --- Fila 2.- Mano de Obra ---
  const fila2 = fila2_1 + importe2_2;
  await db.runAsync(
    `UPDATE partidaDetalles SET Importe = ? WHERE Fila = ? AND IDObra = ?`,
    [fila2, '2', obraId]
  );

  // --- Fila 2.1.- Mano de Obra del presupuesto por renglón constructivo ---
  await db.runAsync(
    `UPDATE partidaDetalles SET Importe = ? WHERE Fila = ? AND IDObra = ?`,
    [fila2_1, '2.1', obraId]
  );

  // --- Fila 3.- Uso de Equipos ---
  const fila3 = fila3_1;
  await db.runAsync(
    `UPDATE partidaDetalles SET Importe = ? WHERE Fila = ? AND IDObra = ?`,
    [fila3, '3', obraId]
  );

  // --- Fila 5.- Costo Directo de Producción = 1 + 2 + 3 + 4 ---
  const fila5 = fila1 + fila2 + fila3 + importe4;
  await db.runAsync(
    `UPDATE partidaDetalles SET Importe = ? WHERE Fila = ? AND IDObra = ?`,
    [fila5, '5', obraId]
  );

  // --- Fila 7.- Total de Costos de Producción de Obra = 5 + 6 ---
  const fila7 = fila5 + importe6;
  await db.runAsync(
    `UPDATE partidaDetalles SET Importe = ? WHERE Fila = ? AND IDObra = ?`,
    [fila7, '7', obraId]
  );

  // --- Fila 9.- Gastos Indirectos = 6 + 8 ---
  const fila9 = importe6 + importe8;
  await db.runAsync(
    `UPDATE partidaDetalles SET Importe = ? WHERE Fila = ? AND IDObra = ?`,
    [fila9, '9', obraId]
  );

  // --- Fila 14.- Total de Gastos de la Obra ---
  // Nota: según la lógica original se usa fila8 + filas 10..13.
  // Si el negocio espera incluir también fila6, cambiar por: fila9 + importe10_13
  const fila14 = importe8 + importe10_13;
  await db.runAsync(
    `UPDATE partidaDetalles SET Importe = ? WHERE Fila = ? AND IDObra = ?`,
    [fila14, '14', obraId]
  );

  // --- Fila 15.- Total de Costos y Gastos = 5 + 9 + (10..13) ---
  const fila15 = fila5 + fila9 + importe10_13;
  await db.runAsync(
    `UPDATE partidaDetalles SET Importe = ? WHERE Fila = ? AND IDObra = ?`,
    [fila15, '15', obraId]
  );

  // --- Fila 16.- Utilidad ---
  const p100utilidades = Number(perfilObra.p100utilidades ?? 1);
  const fila16 = (fila2 + fila3 + importe4 + importe6) * p100utilidades / 100;
  await db.runAsync(
    `UPDATE partidaDetalles SET Importe = ? WHERE Fila = ? AND IDObra = ?`,
    [fila16, '16', obraId]
  );

  // --- Fila 17.- Precio del Servicio de Construcción y Montaje = 15 + 16 ---
  const fila17 = fila15 + fila16;
  await db.runAsync(
    `UPDATE partidaDetalles SET Importe = ? WHERE Fila = ? AND IDObra = ?`,
    [fila17, '17', obraId]
  );

  // --- Fila 18.- A Cobrar = 17 - 1.2 ---
  const fila18 = fila17 - importe1_2;
  await db.runAsync(
    `UPDATE partidaDetalles SET Importe = ? WHERE Fila = ? AND IDObra = ?`,
    [fila18, '18', obraId]
  );

  // --- Actualizar Precio de la Obra ---
  await db.runAsync(
    `UPDATE obras SET precio = ? WHERE id = ?`,
    [fila17, obraId]
  );

  const partidaDetalles = await db.getAllAsync(
    `SELECT * FROM partidaDetalles WHERE IDObra = ?`,
    obraId
  );

  console.log('partidaDetalles ', partidaDetalles);

  return {
    importeMateriales: fila1_1,
    importeManoObra: fila2_1,
    importeEquipos: fila3_1,
  };
};
*/

const num = (v, fallback = 0) => {
  if (v === null || v === undefined) return fallback;
  if (typeof v === 'number') return Number.isFinite(v) ? v : fallback;
  const s = String(v).trim();
  if (s === '' || s.toUpperCase() === 'NULL' || s.toUpperCase() === 'NAN') return fallback;
  const n = Number(s);
  return Number.isFinite(n) ? n : fallback;
};

export const actualizarImportesPartidasDesdeListado = async (db, obraId) => {
  const detallesExistentes = await db.getFirstAsync(
    'SELECT COUNT(*) AS total FROM partidaDetalles WHERE IDObra = ?',
    obraId
  );
  if (!detallesExistentes?.total) {
    await insertarDetallesPartidaPlantilla(db, obraId);
  }

  const perfilObra = await db.getFirstAsync(
    `SELECT COALESCE(perfilsalarial.Incremento, 1) AS Incremento, obras.p100utilidades, obras.p100osde, obras.p100gastosgeneralesadministracion
     FROM obras
     LEFT JOIN perfilsalarial
       ON perfilsalarial.IDPerfilSalarial = obras.perfilsalarial_id
     WHERE obras.id = ?`,
    obraId
  );
  if (!perfilObra) {
    throw new Error(`No se encontró la obra ${obraId} para actualizar sus partidas.`);
  }

  const incremento = num(perfilObra.Incremento, 1);
  if (!Number.isFinite(incremento) || incremento <= 0) {
    throw new Error(`El incremento salarial de la obra ${obraId} no es válido.`);
  }

  const costos = await db.getFirstAsync(
    `SELECT
       COALESCE(SUM(
         CASE WHEN COALESCE(cm, 0) = 1
           THEN COALESCE(CDMateriales, 0) * COALESCE(listadodecantidades.cantidad, 0)
                * COALESCE(obra_objetosdeobras.cantidad, 1)
           ELSE 0
         END
       ), 0) AS importeMateriales,
       COALESCE(SUM(
         COALESCE(CDManoObra, 0) * COALESCE(listadodecantidades.cantidad, 0)
         * COALESCE(obra_objetosdeobras.cantidad, 1)
       ), 0)
         AS importeManoObra,
       COALESCE(SUM(
         COALESCE(CDUsoEquipos, 0) * COALESCE(listadodecantidades.cantidad, 0)
         * COALESCE(obra_objetosdeobras.cantidad, 1)
       ), 0)
         AS importeEquipos
     FROM listadodecantidades
     LEFT JOIN obra_objetosdeobras
       ON obra_objetosdeobras.obra_id = listadodecantidades.obra_id
      AND obra_objetosdeobras.objetodeobra_id = listadodecantidades.objetodeobra_id
     WHERE listadodecantidades.obra_id = ?`,
    obraId
  );

  const fila1_1 = num(costos?.importeMateriales);
  const fila2_1 = num(costos?.importeManoObra) * incremento;
  const fila3_1 = num(costos?.importeEquipos);

  for (const [fila, importe] of [['1.1', fila1_1], ['2.1', fila2_1], ['3.1', fila3_1]]) {
    if (!Number.isFinite(importe)) {
      throw new Error(`No se pudo calcular un importe válido para la fila ${fila}.`);
    }
  }

  // Lectura de filas existentes
  const row1_2 = await db.getFirstAsync(
    `SELECT Importe FROM partidaDetalles WHERE IDObra = ? AND Fila = ?`,
    [obraId, '1.2']
  );
  const row2_2 = await db.getFirstAsync(
    `SELECT Importe FROM partidaDetalles WHERE IDObra = ? AND Fila = ?`,
    [obraId, '2.2']
  );
  const row4 = await db.getFirstAsync(
    `SELECT Importe FROM partidaDetalles WHERE IDObra = ? AND Fila = ?`,
    [obraId, '4']
  );
  const row6 = await db.getFirstAsync(
    `SELECT Importe FROM partidaDetalles WHERE IDObra = ? AND Fila = ?`,
    [obraId, '6']
  );
  const row8 = await db.getFirstAsync(
    `SELECT Importe FROM partidaDetalles WHERE IDObra = ? AND Fila = ?`,
    [obraId, '8']
  );
  const rows10_13 = await db.getFirstAsync(
    `SELECT SUM(Importe) AS Importe
     FROM partidaDetalles
     WHERE IDObra = ? AND Fila IN ('10','11','12','13')`,
    obraId
  );

  const importe1_2   = num(row1_2?.Importe);
  const importe2_2   = num(row2_2?.Importe);
  const importe4     = num(row4?.Importe);
  const importe6     = num(row6?.Importe);
  const importe8     = num(row8?.Importe);
  const importe10_13 = num(rows10_13?.Importe);

  // Helper: update + insert si no existe
  const upsertImporte = async (fila, importe) => {
    const res = await db.runAsync(
      `UPDATE partidaDetalles SET Importe = ? WHERE Fila = ? AND IDObra = ?`,
      [importe, fila, obraId]
    );
    if (!res?.changes) {
      // La fila no existe: insertarla
      // ⚠️ Ajusta columnas obligatorias según tu esquema
      await db.runAsync(
        `INSERT INTO partidaDetalles (IDObra, Fila, Concepto, Importe)
         VALUES (?, ?, ?, ?)`,
        [obraId, fila, `Total ${fila}`, importe]
      );
    }
  };

  const fila1 = fila1_1 + importe1_2;
  await upsertImporte('1', fila1);
  await upsertImporte('1.1', fila1_1);

  const fila2 = fila2_1 + importe2_2;
  await upsertImporte('2', fila2);
  await upsertImporte('2.1', fila2_1);

  const fila3 = fila3_1;
  await upsertImporte('3', fila3);

  const fila5 = fila1 + fila2 + fila3 + importe4;
  await upsertImporte('5', fila5);

  const fila7 = fila5 + importe6;
  await upsertImporte('7', fila7);

  const p100gastosgeneralesadministracion = num(perfilObra.p100gastosgeneralesadministracion, 1);
  let fila8;
  if(perfilObra.p100gastosgeneralesadministracion ){ 
  fila8 = (fila1 + fila2 + fila3 + importe4 - importe1_2) * p100gastosgeneralesadministracion ;
  await upsertImporte('8', fila8);
  await db.runAsync(`UPDATE partidaDetalles SET Importe = null
     WHERE IDObra = ? AND Fila IN ('4.1','4.2','4.3','4.4','4.5','4.6', '4.7', '4.8', '4.9', '4.10', '4.11','4.12','4.13','4.14','4.15','4.16')`,
    obraId);
  } else fila8 = importe8;
  

  const fila9 = importe6 + fila8;
  await upsertImporte('9', fila9);

  const p100osde = num(perfilObra.p100osde, 1);
  const fila12 = (fila1 + fila2 + fila3 + importe4 - importe1_2) * p100osde;
  await upsertImporte('12', fila12);

  // Fila 14: según lógica original = 8 + (10..13)
  // Si debe incluir 6, usar: fila14 = fila9 + importe10_13
  const fila14 = fila8 + importe10_13;
  await upsertImporte('14', fila14);

  const fila15 = fila5 + fila9 + importe10_13;
  await upsertImporte('15', fila15);

  const p100utilidades = num(perfilObra.p100utilidades, 1);
  const fila16 = (fila2 + fila3 + importe4 + importe6) * p100utilidades / 100;
  await upsertImporte('16', fila16);

  const fila17 = fila15 + fila16;
  await upsertImporte('17', fila17);

  const fila18 = fila17 - importe1_2;
  await upsertImporte('18', fila18);

  // Solo actualizar precio si fila17 es finito
  if (Number.isFinite(fila17)) {
    await db.runAsync(
      `UPDATE obras SET precio = ? WHERE id = ?`,
      [fila17, obraId]
    );
  } else {
    throw new Error(`El precio calculado de la obra ${obraId} no es válido: ${fila17}`);
  }

  const partidaDetalles = await db.getAllAsync(
    `SELECT * FROM partidaDetalles WHERE IDObra = ?`,
    obraId
  );
  //console.log('partidaDetalles ', partidaDetalles);

  return {
    importeMateriales: fila1_1,
    importeManoObra: fila2_1,
    importeEquipos: fila3_1,
    precio: fila17,
  };
};

export const recalcularListadoCantidadesParaObra = async (
  db,
  obraId,
  onProgress
) => {
  const perfilObra = await db.getFirstAsync(
    `SELECT COALESCE(perfilsalarial.Incremento, 1) AS Incremento
     FROM obras
     LEFT JOIN perfilsalarial
       ON perfilsalarial.IDPerfilSalarial = obras.perfilsalarial_id
     WHERE obras.id = ?`,
    obraId
  );
  if (!perfilObra) {
    throw new Error(`No se encontró la obra ${obraId} para recalcular sus cantidades.`);
  }
  const incremento = Number(perfilObra.Incremento ?? 1);
  if (!Number.isFinite(incremento)) {
    throw new Error(`El incremento salarial de la obra ${obraId} no es válido.`);
  }

  const renglones = await db.getAllAsync(
    `SELECT
       listadodecantidades.id,
       listadodecantidades.IDRVariante,
       listadodecantidades.IDRecurso,
       listadodecantidades.cantidad,
       listadodecantidades.precioRecurso,
       listadodecantidades.cm,
       COALESCE(obra_objetosdeobras.cantidad, 1) AS cantidad_objeto
     FROM listadodecantidades
     LEFT JOIN obra_objetosdeobras
       ON obra_objetosdeobras.obra_id = listadodecantidades.obra_id
      AND obra_objetosdeobras.objetodeobra_id = listadodecantidades.objetodeobra_id
     WHERE listadodecantidades.obra_id = ?
     ORDER BY id`,
    obraId
  );
  let precioTotalObra = 0;

  for (let index = 0; index < renglones.length; index += 1) {
    const renglon = renglones[index];
    const costos = await obtenerCostosDirectosParaAsignacion(
      db,
      obraId,
      renglon.IDRVariante,
      renglon.IDRecurso,
      incremento
    );

    
    const precio =
      costos.CDMOEquipos +
      (Number(renglon.cm) === 1 ? costos.CDMateriales : 0);
    const cantidad = Number(renglon.cantidad ?? 0);
    if (!Number.isFinite(precio) || !Number.isFinite(cantidad)) {
      throw new Error(
        `No se pudo recalcular el renglón ${renglon.id} de la obra ${obraId}.`
      );
    }

    const precioRecurso = renglon.IDRecurso ? precio : renglon.precioRecurso;
    const resultado = await db.runAsync(
      `UPDATE listadodecantidades
       SET precio = ?, precioRecurso = ?, CDMateriales = ?, CDManoObra = ?,
           CDUsoEquipos = ?, CDMOEquipos = ?, peso = ?
       WHERE id = ? AND obra_id = ?`,
      precio,
      precioRecurso,
      costos.CDMateriales,
      costos.CDManoObra,
      costos.CDUsoEquipos,
      costos.CDMOEquipos,
      costos.peso,
      renglon.id,
      obraId
    );
    if (resultado.changes !== 1) {
      throw new Error(`No se actualizó el renglón ${renglon.id} de la obra ${obraId}.`);
    }

    precioTotalObra += cantidad * precio * Number(renglon.cantidad_objeto ?? 1);
    /*
    if (typeof onProgress === 'function') {
      await onProgress(index + 1, renglones.length);
    }
      */
  }

  await db.runAsync(
    'UPDATE obras SET precio = ? WHERE id = ?',
    precioTotalObra,
    obraId
  );
  await actualizarImportesPartidasDesdeListado(db, obraId);
  return { totalRenglones: renglones.length, precioTotalObra };
};

export const actualizarImportesMOPartidaDetalles = async (
  db,
  obraId,
  factor,
  onProgress
) => {
  if (!Number.isFinite(factor)) {
    throw new Error('No se pudo determinar el factor para actualizar ImporteMO.');
  }

  const filas = await db.getAllAsync(
    `SELECT rowid AS detalleId, IDObra, IDPresupuesto, Fila, ImporteMO
     FROM partidaDetalles
     WHERE IDObra = ?
     ORDER BY IDPresupuesto, Fila`,
    obraId
  );
  const presupuestos = new Map();
  for (const fila of filas) {
    const presupuestoId = String(fila.IDPresupuesto);
    if (!presupuestos.has(presupuestoId)) presupuestos.set(presupuestoId, []);
    presupuestos.get(presupuestoId).push(fila);
  }

  const leerImporteMO = (fila) => {
    const valor = String(fila.ImporteMO ?? '').trim();
    if (!valor || valor.toUpperCase() === 'NULL') return null;
    const importe = Number(valor.replace(',', '.'));
    if (!Number.isFinite(importe)) {
      throw new Error(
        `El ImporteMO de la fila ${fila.Fila} no es numérico y no puede actualizarse.`
      );
    }
    return importe;
  };

  let completados = 0;
  for (const filasPresupuesto of presupuestos.values()) {
    const filasPorNumero = new Map(
      filasPresupuesto.map((fila) => [String(fila.Fila ?? '').trim(), fila])
    );
    const hijosPorPadre = new Map();
    for (const fila of filasPresupuesto) {
      const numeroFila = String(fila.Fila ?? '').trim();
      const ultimoPunto = numeroFila.lastIndexOf('.');
      if (ultimoPunto <= 0) continue;

      const filaPadre = filasPorNumero.get(numeroFila.slice(0, ultimoPunto));
      if (!filaPadre) continue;
      if (!hijosPorPadre.has(filaPadre.detalleId)) {
        hijosPorPadre.set(filaPadre.detalleId, []);
      }
      hijosPorPadre.get(filaPadre.detalleId).push(fila);
    }

    const actualizarFila = async (fila, valor) => {
      const resultado = await db.runAsync(
        `UPDATE partidaDetalles
         SET ImporteMO = ?
         WHERE rowid = ? AND IDObra = ? AND IDPresupuesto = ?`,
        valor,
        fila.detalleId,
        fila.IDObra ?? obraId,
        fila.IDPresupuesto
      );
      if (resultado.changes !== 1) {
        throw new Error(`No se pudo actualizar ImporteMO en la fila ${fila.Fila}.`);
      }
      fila.ImporteMO = valor;
      completados += 1;
      /*
      if (typeof onProgress === 'function') {
        await onProgress(completados, filas.length);
      }
        */
    };

    for (const fila of filasPresupuesto) {
      if (hijosPorPadre.has(fila.detalleId)) continue;
      const importe = leerImporteMO(fila);
      if (importe === null) {
        completados += 1;
        /*
        if (typeof onProgress === 'function') {
          await onProgress(completados, filas.length);
        }
          */
        continue;
      }
      const importeActualizado = importe * factor;
      if (!Number.isFinite(importeActualizado)) {
        throw new Error(`El nuevo ImporteMO de la fila ${fila.Fila} no es válido.`);
      }
      await actualizarFila(fila, importeActualizado.toFixed(2));
    }

    const filasPadre = filasPresupuesto
      .filter((fila) => hijosPorPadre.has(fila.detalleId))
      .sort(
        (a, b) =>
          String(b.Fila ?? '').split('.').length -
          String(a.Fila ?? '').split('.').length
      );
    for (const filaPadre of filasPadre) {
      let total = 0;
      let tieneImportes = false;
      for (const hijo of hijosPorPadre.get(filaPadre.detalleId)) {
        const importe = leerImporteMO(hijo);
        if (importe === null) continue;
        total += importe;
        tieneImportes = true;
      }
      await actualizarFila(filaPadre, tieneImportes ? total.toFixed(2) : 'NULL');
    }
  }

  return filas.length;
};

export const agregarRCalObra = async (
  db,
  obra_id,
  IDSubEtapa,
  objetodeobra_id,
  IDRVariante,
  cantidad,
  precio,
  precioRecurso = null,
  observaciones,
  IDRecurso,
  um, 
  descripcion,
  conMateriales,
  orden = null,
  sincronizarPartidas = true
) => {
  // Si no se proporciona orden, calcular el siguiente disponible
  if (orden === null) {
    const maxOrderResult = await db.getFirstAsync(
      'SELECT MAX(orden) as max_orden FROM listadodecantidades WHERE obra_id = ? AND objetodeobra_id = ?',
      [obra_id, objetodeobra_id]
    );
    orden = (maxOrderResult?.max_orden ?? 0) + 1;
  }

  const costosDirectos = await obtenerCostosDirectosParaAsignacion(
    db,
    obra_id,
    IDRVariante,
    IDRecurso
  );

  //console.log('Costo:', costosDirectos);


  const incluyeMateriales = Number(conMateriales) === 1;
  const precioCalculado =
    costosDirectos.CDMOEquipos +
    (incluyeMateriales ? costosDirectos.CDMateriales : 0);
  const precioRecursoCalculado = IDRecurso ? precioCalculado : null;

  const resultado = await db.runAsync(
    `INSERT INTO listadodecantidades
      (obra_id, objetodeobra_id, IDRVariante, cantidad, precio, precioRecurso,
       observaciones, IDRecurso, IDSubEtapa, um, descripcion, cm, orden,
       CDMateriales, CDManoObra, CDUsoEquipos, CDMOEquipos, peso)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    obra_id,
    objetodeobra_id,
    IDRVariante,
    cantidad,
    precioCalculado,
    precioRecursoCalculado,
    observaciones,
    IDRecurso,
    IDSubEtapa,
    um,
    descripcion,
    incluyeMateriales ? 1 : 0,
    orden,
    costosDirectos.CDMateriales,
    costosDirectos.CDManoObra,
    costosDirectos.CDUsoEquipos,
    costosDirectos.CDMOEquipos,
    costosDirectos.peso
  );
  if (sincronizarPartidas) {
    await actualizarImportesPartidasDesdeListado(db, obra_id);
  }
  return resultado;
}

export const agregarRenglonesCalObraEnLote = async (
  db,
  obra_id,
  objetodeobra_id,
  renglones,
  observaciones
) => {
  if (!renglones.length) {
    throw new Error('No hay renglones para importar.');
  }

  const statement = await db.prepareAsync(
    `INSERT INTO listadodecantidades
      (obra_id, objetodeobra_id, IDRVariante, cantidad, precio, precioRecurso,
       observaciones, IDRecurso, IDSubEtapa, um, descripcion, cm, orden,
       CDMateriales, CDManoObra, CDUsoEquipos, CDMOEquipos, peso)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  let montoTotal = 0;

  try {
    await db.withTransactionAsync(async () => {
      const perfil = await db.getFirstAsync(
        `SELECT COALESCE(perfilsalarial.Incremento, 1) AS Incremento
         FROM obras
         LEFT JOIN perfilsalarial
           ON perfilsalarial.IDPerfilSalarial = obras.perfilsalarial_id
         WHERE obras.id = ?`,
        obra_id
      );
      if (!perfil) {
        throw new Error(`No se encontró la obra ${obra_id} para importar sus renglones.`);
      }

      const incremento = Number(perfil.Incremento ?? 1);
      if (!Number.isFinite(incremento)) {
        throw new Error(`El incremento salarial de la obra ${obra_id} no es válido.`);
      }

      const resultadoOrden = await db.getFirstAsync(
        `SELECT COALESCE(MAX(orden), 0) AS max_orden
         FROM listadodecantidades
         WHERE obra_id = ? AND objetodeobra_id = ?`,
        obra_id,
        objetodeobra_id
      );
      let orden = Number(resultadoOrden?.max_orden ?? 0) + 1;
      const costosPorRenglon = new Map();

      for (const renglon of renglones) {
        const claveCostos = renglon.IDRecurso
          ? `recurso:${renglon.IDRecurso}`
          : `renglon:${renglon.IDRVariante}`;
        let costosDirectos = costosPorRenglon.get(claveCostos);
        if (!costosDirectos) {
          costosDirectos = await obtenerCostosDirectosParaAsignacion(
            db,
            obra_id,
            renglon.IDRVariante,
            renglon.IDRecurso,
            incremento
          );
          costosPorRenglon.set(claveCostos, costosDirectos);
        }

        const incluyeMateriales = Number(renglon.cm) === 1;
        const precioCalculado =
          costosDirectos.CDMOEquipos +
          (incluyeMateriales ? costosDirectos.CDMateriales : 0);
        const cantidad = Number(renglon.cantidad ?? 0);

        if (!Number.isFinite(precioCalculado) || !Number.isFinite(cantidad)) {
          throw new Error(`No se pudo calcular un importe válido para ${renglon.IDRVariante}.`);
        }

        const resultado = await statement.executeAsync(
          obra_id,
          objetodeobra_id,
          renglon.IDRVariante,
          cantidad,
          precioCalculado,
          renglon.IDRecurso ? precioCalculado : null,
          observaciones,
          renglon.IDRecurso,
          renglon.IDSubEtapa,
          renglon.um || 'u',
          renglon.descripcion,
          incluyeMateriales ? 1 : 0,
          orden,
          costosDirectos.CDMateriales,
          costosDirectos.CDManoObra,
          costosDirectos.CDUsoEquipos,
          costosDirectos.CDMOEquipos,
          costosDirectos.peso
        );
        if (resultado.changes !== 1) {
          throw new Error(`No se pudo importar el renglón ${renglon.IDRVariante}.`);
        }

        montoTotal += cantidad * precioCalculado;
        orden += 1;
      }
    });
  } finally {
    await statement.finalizeAsync();
  }

  return montoTotal;
};

export const obtenerRenglonesAsignados = (db, obraId) => {
  return db.getAllAsync(
    `SELECT listadodecantidades.id AS asignacion_id,
            listadodecantidades.objetodeobra_id,
            listadodecantidades.obra_id,
            listadodecantidades.IDRVariante,
            listadodecantidades.IDSubEtapa,
            listadodecantidades.cantidad,
            listadodecantidades.precio,
            listadodecantidades.precioRecurso,
            listadodecantidades.observaciones,
            listadodecantidades.um,
            listadodecantidades.cm as conMateriales,
            listadodecantidades.orden,
            listadodecantidades.desglozado,
            listadodecantidades.desglozado_padre_id,
            COALESCE(recursos.IDRecurso, listadodecantidades.IDRecurso) AS IDRecurso,
            objetosdeobras.objetodeobra,
            rvariantes.RVariante,
            rvariantes.UM,
            unidadesmedidas.umedicion,
            recursos.Recurso AS suministro_nombre,
            recursotipos.tiporecurso AS suministro_tipo,
            suministro_unidades.umedicion AS suministro_unidad,
            recursos.Precio AS suministro_precio,
            COALESCE(recursos.PrecioPropio, 0) AS suministro_precio_propio,
             sobregrupos.SobreGrupo,
             subetapas.SubEtapa,
             grupos.Grupo,
             subgrupos.SubGrupo,
             obras.perfilsalarial_id
      FROM listadodecantidades
      LEFT JOIN objetosdeobras ON objetosdeobras.id = listadodecantidades.objetodeobra_id
      LEFT JOIN rvariantes ON rvariantes.IDRVariante = listadodecantidades.IDRVariante
      LEFT JOIN unidadesmedidas ON unidadesmedidas.um = rvariantes.UM
      LEFT JOIN recursos ON recursos.IDRecurso = listadodecantidades.IDRecurso
      LEFT JOIN subetapas ON subetapas.IDSubEtapa = listadodecantidades.IDSubEtapa
      LEFT JOIN recursotipos ON recursotipos.idtiporecurso = recursos.tipo
      LEFT JOIN unidadesmedidas AS suministro_unidades ON suministro_unidades.um = recursos.UM
      LEFT JOIN subgrupos ON subgrupos.IDSubGrupo = rvariantes.IDSubGrupo
      LEFT JOIN grupos ON grupos.IDGrupo = subgrupos.IDGrupo
      LEFT JOIN sobregrupos ON sobregrupos.IDSobreGrupo = grupos.IDSobreGrupo
      LEFT JOIN obras ON obras.id = listadodecantidades.obra_id
     WHERE listadodecantidades.obra_id = ?
     ORDER BY 
              listadodecantidades.objetodeobra_id ASC,
              COALESCE(listadodecantidades.orden, 999999) ASC,
              COALESCE(listadodecantidades.desglozado_padre_id, listadodecantidades.id) ASC,
              CASE WHEN listadodecantidades.desglozado = 1 THEN 0 ELSE 1 END ASC,
              
              listadodecantidades.rowid ASC`,
    obraId
  );
};

export const obtenerPartidasDetalles = (db, obraId) => {
  return db.getAllAsync(
    `SELECT partidaDetalles.*
      FROM partidaDetalles
     WHERE partidaDetalles.IDObra = ?`,
    obraId
  );
};

// Función para obtener un renglón asignado específico por su ID de asignación
export const obtenerRenglonAsignadoAlLCPorId = (db, asignacionId) => {  
  return db.getFirstAsync(
    `SELECT listadodecantidades.id AS asignacion_id,
            listadodecantidades.obra_id,
            listadodecantidades.objetodeobra_id,
            listadodecantidades.IDRVariante,
            listadodecantidades.IDSubEtapa,
            listadodecantidades.cantidad,
            listadodecantidades.precio,
            listadodecantidades.observaciones,
            listadodecantidades.um,
            listadodecantidades.IDRecurso,
            listadodecantidades.descripcion,
            listadodecantidades.cm,
            listadodecantidades.orden,
            objetosdeobras.objetodeobra,
            rvariantes.RVariante,
            rvariantes.UM,
            unidadesmedidas.umedicion,
            recursos.Recurso AS suministro_nombre,
            COALESCE(recursos.PrecioPropio, 0) AS suministro_precio_propio,
            sobregrupos.SobreGrupo,
            subetapas.SubEtapa,
            grupos.Grupo,
            subgrupos.SubGrupo
     FROM listadodecantidades
     LEFT JOIN objetosdeobras ON objetosdeobras.id = listadodecantidades.objetodeobra_id
     LEFT JOIN rvariantes ON rvariantes.IDRVariante = listadodecantidades.IDRVariante
     LEFT JOIN unidadesmedidas ON unidadesmedidas.um = rvariantes.UM
     LEFT JOIN recursos ON recursos.IDRecurso = listadodecantidades.IDRecurso
     LEFT JOIN subetapas ON subetapas.IDSubEtapa = listadodecantidades.IDSubEtapa
     LEFT JOIN subgrupos ON subgrupos.IDSubGrupo = rvariantes.IDSubGrupo
     LEFT JOIN grupos ON grupos.IDGrupo = subgrupos.IDGrupo
     LEFT JOIN sobregrupos ON sobregrupos.IDSobreGrupo = grupos.IDSobreGrupo
     WHERE listadodecantidades.id = ?`,
    asignacionId
  );
};

export const eliminarObjetosDeLaObra = async (db, obraId, objetoDeObraId) => {
  const resultado = await db.runAsync(
    `DELETE FROM listadodecantidades
     WHERE obra_id = ? AND objetodeobra_id = ?`,
    obraId,
    objetoDeObraId
  );
  await db.runAsync(
    `DELETE FROM obra_objetosdeobras
     WHERE obra_id = ? AND objetodeobra_id = ?`,
    obraId,
    objetoDeObraId
  );
  await actualizarImportesPartidasDesdeListado(db, obraId);
  return resultado;
};

export const eliminarRenglonAsignado = async (db, obraId, asignacionId) => {
  const resultado = await db.runAsync(
    `DELETE FROM listadodecantidades
     WHERE obra_id = ? AND id = ?`,
    obraId,
    asignacionId
  );
  await actualizarImportesPartidasDesdeListado(db, obraId);
  return resultado;
};

// Función para actualizar el orden de un renglón
export const actualizarOrdenRenglon = (db, renglonId, nuevoOrden) => {
  return db.runAsync(
    `UPDATE listadodecantidades
     SET orden = ?
     WHERE id = ?`,
    [nuevoOrden, renglonId]
  );
};

// Función para actualizar un renglón asignado a una obra (edición)
export const actualizarRenglonObra = async (
  db,
  renglonId,
  obra_id,
  objetodeobra_id,
  IDSubEtapa,
  cantidad,
  precio,
  precioRecurso = null,
  observaciones,
  IDRecurso = null,
  um = null,
  descripcion = null,
  cm = null,
  sincronizarPartidas = true
) => {
  const renglonActual = await db.getFirstAsync(
    `SELECT IDRVariante
     FROM listadodecantidades
     WHERE id = ? AND obra_id = ?`,
    renglonId,
    obra_id
  );
  if (!renglonActual) {
    throw new Error(`No se encontró el renglón ${renglonId} de la obra ${obra_id}.`);
  }
  const costosDirectos = await obtenerCostosDirectosParaAsignacion(
    db,
    obra_id,
    renglonActual.IDRVariante,
    IDRecurso
  );
  const incluyeMateriales = Number(cm) === 1;
  const precioCalculado =
    costosDirectos.CDMOEquipos +
    (incluyeMateriales ? costosDirectos.CDMateriales : 0);
  const precioRecursoCalculado = IDRecurso ? precioCalculado : null;

  const resultado = await db.runAsync(
    `UPDATE listadodecantidades
     SET obra_id = ?,
         objetodeobra_id = ?,
         IDSubEtapa = ?,
         cantidad = ?,
         precio = ?,
         precioRecurso = ?,
         observaciones = ?,
         IDRecurso = ?,
         um = ?,
         descripcion = ?,
         cm = ?,
         CDMateriales = ?,
         CDManoObra = ?,
         CDUsoEquipos = ?,
         CDMOEquipos = ?,
         peso = ?
     WHERE id = ?`,
    obra_id,
    objetodeobra_id,
    IDSubEtapa,
    cantidad,
    precioCalculado,
    precioRecursoCalculado,
    observaciones,
    IDRecurso,
    um,
    descripcion,
    incluyeMateriales ? 1 : 0,
    costosDirectos.CDMateriales,
    costosDirectos.CDManoObra,
    costosDirectos.CDUsoEquipos,
    costosDirectos.CDMOEquipos,
    costosDirectos.peso,
    renglonId
  );
  if (resultado.changes !== 1) {
    throw new Error(`No se pudo actualizar el renglón ${renglonId} de la obra ${obra_id}.`);
  }
  if (sincronizarPartidas) {
    await actualizarImportesPartidasDesdeListado(db, obra_id);
  }
  return resultado;
};

// Función para reordenar múltiples renglones de una vez
export const reordenarRenglones = async (db, obraId, renglonesOrdenados) => {
  // renglonesOrdenados es un array de objetos { id, orden }
  await db.withTransactionAsync(async () => {
    for (const { id, orden } of renglonesOrdenados) {
      await db.runAsync(
        `UPDATE listadodecantidades
         SET orden = ?
         WHERE id = ? AND obra_id = ?`,
        [orden, id, obraId]
      );
    }
  });
};


/*
export const actualizarPrecioObra = async (db, obraId) => {

  const asignados = await obtenerRenglonesAsignados(db, obraId);

  let Precio = 0;
  for (const renglon of asignados) {
    if(!renglon.IDRecurso){
       Precio += renglon.cantidad * renglon.precio;
    } else {
      Precio += renglon.cantidad * renglon.precioRecurso;
    }   
  }

  //update
  db.runAsync(
    `UPDATE obras SET 
    precio = ?
    WHERE id = ?
    `,
    [Precio, obraId]
  );

  return Precio
};
*/

export const actualizarPrecioObra = async (db, obraId) => {
  // 1. Obtenemos todos los renglones asignados a la obra
  const asignados = await obtenerRenglonesAsignados(db, obraId);
  const partidasDetalles = await obtenerPartidasDetalles(db, obraId);
  const cantidadesObjeto = await db.getAllAsync(
    `SELECT objetodeobra_id, cantidad
     FROM obra_objetosdeobras
     WHERE obra_id = ?`,
    obraId
  );
  const cantidadPorObjeto = new Map(
    cantidadesObjeto.map((item) => [String(item.objetodeobra_id), Number(item.cantidad ?? 1)])
  );

  //console.log('partidasDetalles',partidasDetalles);

  let precioTotalObra = 0;

  for (const renglon of asignados) {
    // Determinamos si el renglón incluye materiales (cm) o no
    const conMateriales = Number(renglon.cm) === 1;
    
    // Obtenemos el incremento del perfil salarial. Si no viene en el renglón, asumimos 1.
    // Nota: Asumimos que obtenerRenglonesAsignados ya hace el JOIN con perfilsalarial y trae 'Incremento'.
    const incremento = Number(renglon.Incremento ?? 1);

    let precioUnitario = 0;

    // Lógica de cálculo:
    // Si el renglón tiene un suministro asociado (IDRecurso no es nulo y no es un RC principal)
    if (renglon.IDRecurso && renglon.precioRecurso !== null) {
      // Para suministros, a veces el precio ya incluye todo, o se calcula a partir de sus componentes
      // Si el suministro viene de un desglose, usamos su precioRecurso directamente (o aplicamos incremento si es MO)
      // Aquí asumimos que precioRecurso ya es el precio final del suministro.
      precioUnitario = Number(renglon.precioRecurso);
      if (!Number.isFinite(precioUnitario)) {
        precioUnitario = Number(renglon.precio);
      }
      if (!Number.isFinite(precioUnitario)) {
        precioUnitario = 0;
      }
    } else {
      // Si es un Renglón Constructivo (RC) principal o un renglón simple:
      // Calculamos su precio usando los Costos Directos
      const cdManoObra = Number(renglon.CDManoObra ?? 0);
      const cdEquipos = Number(renglon.CDUsoEquipos ?? 0);
      const cdMateriales = Number(renglon.CDMateriales ?? 0);

      // Aplicamos el incremento SOLO a la mano de obra
      const costoManoObraAjustado = cdManoObra * incremento;

      if (conMateriales) {
        precioUnitario = costoManoObraAjustado + cdEquipos + cdMateriales;
      } else {
        precioUnitario = costoManoObraAjustado + cdEquipos;
      }

      // Si por alguna razón los CD no están (vienen en 0), usamos el precio base guardado como fallback
      if (precioUnitario === 0 && renglon.precio) {
        precioUnitario = Number(renglon.precio);
      }
    }

    // Sumamos al total de la obra
    const cantidadObjeto = cantidadPorObjeto.get(String(renglon.objetodeobra_id)) ?? 1;
    precioTotalObra += Number(renglon.cantidad ?? 0) * precioUnitario * cantidadObjeto;
  }

  // 2. Actualizamos el precio total en la tabla de obras
  await db.runAsync(
    `UPDATE obras SET precio = ? WHERE id = ?`,
    precioTotalObra,
    obraId
  );

  return precioTotalObra;
};
  /**
   "IDRVariante": "041424", 
"IDRecurso": "0002204345", 
"IDSubEtapa": "1101", 
"UM": "m3", 
"cantidad": 10, 
"perfilsalarial_id": 6, 
"precio": 206.51073319999998, 
"precioRecurso": 206.51073319999998, 
"suministro_nombre": "HORMIGON 250KG/CM2 100% GRAVIL.HECH.OBRA C/HORM.ESTAC.", 
"suministro_precio": 2423.779, 
"suministro_unidad": 
"m3", 
"um": "m3", 
"umedicion": "m3"


"IDRVariante": "041424", 
"IDRecurso": "3999990000", 
"IDSubEtapa": "1101", 
"UM": "m3", 
"cantidad": 2.283, 
"objetodeobra": "Caseta de Vigilancia", 
"objetodeobra_id": 2, 
"obra_id": 21, 
"observaciones": null, 
"orden": 2, 
"perfilsalarial_id": 6, 
"precio": 171.9, 
"precioRecurso": 2.8, 
"suministro_nombre": "AGUA POTABLE", 
"suministro_precio": 2.8, 
"suministro_tipo": "MATERIALES", 
"suministro_unidad": "m3", 
"um": "m3", 
"umedicion": "m3"



"IDRVariante": "041424", 
"IDRecurso": null, 
"UM": "m3", 
"cantidad": 10, 
"perfilsalarial_id": 1, 
"precio": 58.49999999999999, 
"precioRecurso": 0, 
"suministro_nombre": null, 
"suministro_precio": null, 
"suministro_tipo": null, 
"suministro_unidad": null, 
"um": "m3", 
"umedicion": "m3"

   */




//SUMINISTROS

const tiposPermitidosSuministro = [
  'MATERIAL',
  'MATERIALES',
  'JUEGO',
  'JUEGOS',
  'SEMIELABORADO',
  'SEMIELABORADOS',
];

const crearCondicionSuministros = (filtro = '', tipos = null) => {
  const filtroNormalizado = filtro.trim();

  if (Array.isArray(tipos) && tipos.length > 0) {
    const tipoSql = `UPPER(TRIM(recursos.Tipo)) IN (${tipos.map(() => '?').join(', ')})`;
    const tipoParams = tipos.map(t => String(t).toUpperCase().trim());
    if (!filtroNormalizado) {
      return { sql: `WHERE ${tipoSql}`, parametros: tipoParams };
    }
    const patron = `%${filtroNormalizado}%`;
    return {
      sql: `WHERE ${tipoSql}
             AND (recursos.IDRecurso LIKE ? OR recursos.Recurso LIKE ? OR recursotipos.tiporecurso LIKE ?)`,
      parametros: [...tipoParams, patron, patron, patron],
    };
  }

  const tiposSql = tiposPermitidosSuministro.map(() => '?').join(', ');
  if (!filtroNormalizado) {
    return {
      sql: `WHERE UPPER(TRIM(COALESCE(recursotipos.tiporecurso, ''))) IN (${tiposSql})`,
      parametros: tiposPermitidosSuministro,
    };
  }
  const patron = `%${filtroNormalizado}%`;
  return {
    sql: `WHERE UPPER(TRIM(COALESCE(recursotipos.tiporecurso, ''))) IN (${tiposSql})
           AND (recursos.IDRecurso LIKE ? OR recursos.Recurso LIKE ? OR recursotipos.tiporecurso LIKE ?)`,
    parametros: [...tiposPermitidosSuministro, patron, patron, patron],
  };
};

export const obtenerSuministros = async (db, limite = 50, offset = 0, filtro = '', tipos = null) => {
  const { sql, parametros } = crearCondicionSuministros(filtro, tipos);
  const queryParametros = [...parametros, limite, offset];

  return db.getAllAsync(
    `SELECT recursos.IDRecurso,
            recursos.Recurso,
            recursos.Tipo,
            recursos.UM,
            recursos.Precio,
            recursos.Peso,
            recursos.PMerma,
            recursos.Activo,
            COALESCE(recursos.PrecioPropio, 0) AS PrecioPropio,
            recursotipos.tiporecurso,
            unidadesmedidas.umedicion
    FROM recursos
    LEFT JOIN recursotipos ON recursotipos.idtiporecurso = recursos.Tipo
    LEFT JOIN unidadesmedidas ON unidadesmedidas.um = recursos.UM
    ${sql}
    ORDER BY (recursos.Recurso IS NULL OR TRIM(recursos.Recurso) = '') ASC,
             recursos.Recurso COLLATE NOCASE,
             recursos.IDRecurso
    LIMIT ? OFFSET ?`,
    ...queryParametros
  );
};

export const contarSuministros = async (db, filtro = '', tipos = null) => {
  const { sql, parametros } = crearCondicionSuministros(filtro, tipos);
  const row = await db.getFirstAsync(
    `SELECT COUNT(*) AS total
     FROM recursos
     LEFT JOIN recursotipos ON recursotipos.idtiporecurso = recursos.Tipo
     ${sql}`,
    ...parametros
  );
  return row?.total ?? 0;
};export const obtenerComponentesSuministro = async (db, idRecurso) => {
  try {
    return await db.getAllAsync(
      `SELECT rc.*, c.Norma, rt.tiporecurso, um.umedicion,
        (SELECT perfilsalarial.Incremento FROM perfilsalarial JOIN obras ON obras.perfilsalarial_id = perfilsalarial.IDPerfilSalarial JOIN generales ON generales.obra_activa = obras.id LIMIT 1) AS Incremento
        FROM crecursos c
        LEFT JOIN recursos rn ON rn.IDRecurso = c.IDRecursoNorma
        LEFT JOIN recursos rc ON rc.IDRecurso = c.IDRecurso
        LEFT JOIN recursotipos rt ON rt.idtiporecurso = rc.Tipo
        LEFT JOIN unidadesmedidas um ON um.um = rc.UM
        WHERE c.IDRecursoNorma = ?`,
      [idRecurso]
    );
  } catch (e) {
    console.warn('obtenerComponentesSuministro error', e);
    return [];
  }
};
